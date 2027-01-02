import {
  AGENT_CONTAINERS,
  AGENT_RECORDS,
  type AgentContainersApi,
  type AgentHealthOptions,
  type AgentRecordsApi,
  MICROVM_ISOLATION_LEVEL,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import {
  OPENCODE_INSTANCE_DISPOSE_TIMEOUT_MS,
  OPENCODE_INSTANCE_READY_TIMEOUT_MS,
  OPENCODE_INSTANCE_READY_TTL_MS,
  OPENCODE_INTERRUPTED_INSTANCE_STATUS,
  OPENCODE_SERVER_PORT,
} from '../constants/opencode.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import type { CachedOpencodeClient, OpenCodeConnection } from '../types/opencode-connection.types';
import type { CreateOpencodeClient, OpencodeClient } from '../types/opencode-sdk.types';

/**
 * Builds and caches OpenCode HTTP clients per agent worker.
 * Uses dynamic import because `@opencode-ai/sdk` is ESM-only.
 */
@Injectable()
export class OpenCodeServerClient {
  private readonly logger = new Logger(OpenCodeServerClient.name);
  private readonly clients = new Map<string, CachedOpencodeClient>();
  private createClientPromise: Promise<CreateOpencodeClient> | null = null;
  /** Running instance checks per `agentId:containerId` (concurrent callers share one). */
  private readonly instanceChecks = new Map<string, Promise<boolean>>();
  /** `agentId:containerId` → time until which the directory instance counts as verified. */
  private readonly instanceReadyUntil = new Map<string, number>();

  constructor(
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
    @Inject(AGENT_CONTAINERS) private readonly containers: AgentContainersApi,
  ) {}

  /**
   * Resolves worker base URL + Basic auth for raw OpenCode HTTP calls.
   * Used for APIs missing from the v1 `@opencode-ai/sdk` client (e.g. question reply).
   */
  async resolveConnection(agentId: string, containerId: string): Promise<OpenCodeConnection> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    const password = agent.assistantServerPassword;

    if (!password) {
      throw new Error(`OpenCode server password is not configured for agent ${agentId}`);
    }

    const baseUrl = await this.resolveBaseUrl(containerId);
    const username = OPENCODE_SETTINGS.values.serverUsername;

    return {
      baseUrl,
      authorization: this.basicAuthHeader(username, password),
    };
  }

  async getClient(agentId: string, containerId: string): Promise<OpencodeClient> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    const password = agent.assistantServerPassword;

    if (!password) {
      throw new Error(`OpenCode server password is not configured for agent ${agentId}`);
    }

    const baseUrl = await this.resolveBaseUrl(containerId);
    const cached = this.clients.get(agentId);

    if (cached && cached.baseUrl === baseUrl && cached.password === password && cached.containerId === containerId) {
      return cached.client;
    }

    const createOpencodeClient = await this.loadCreateClient();
    const username = OPENCODE_SETTINGS.values.serverUsername;
    const authorization = this.basicAuthHeader(username, password);
    const client = createOpencodeClient({
      baseUrl,
      headers: {
        Authorization: authorization,
      },
    });

    this.clients.set(agentId, { client, baseUrl, password, containerId });
    this.logger.debug(`Created OpenCode HTTP client for agent ${agentId} at ${baseUrl}`);

    return client;
  }

  invalidate(agentId: string): void {
    this.clients.delete(agentId);

    for (const key of this.instanceReadyUntil.keys()) {
      if (key.startsWith(`${agentId}:`)) {
        this.instanceReadyUntil.delete(key);
      }
    }
  }

  /**
   * Forget that the directory instance was verified (OpenCode disposed it after a config change), then bootstrap the
   * new instance right away with a request without a short timeout, like after a (re)start. Not awaited: callers
   * that need the instance await {@link ensureInstanceReady}, which joins this check.
   */
  reloadInstance(agentId: string, containerId: string): void {
    this.instanceReadyUntil.delete(`${agentId}:${containerId}`);
    void this.ensureInstanceReady(agentId, containerId);
  }

  /**
   * Make sure the worker's directory instance is bootstrapped and usable before short-timeout calls or prompts reach
   * it: one request without a short timeout performs (or waits for) the bootstrap, and an instance stuck after an
   * interrupted bootstrap ({@link OPENCODE_INTERRUPTED_INSTANCE_STATUS}) is disposed and bootstrapped again.
   * Best effort: never throws; `false` when the instance could not be verified (callers continue as before).
   */
  ensureInstanceReady(agentId: string, containerId: string, connection?: OpenCodeConnection): Promise<boolean> {
    const key = `${agentId}:${containerId}`;

    if ((this.instanceReadyUntil.get(key) ?? 0) > Date.now()) {
      return Promise.resolve(true);
    }

    let pending = this.instanceChecks.get(key);

    if (!pending) {
      pending = this.checkInstance(agentId, containerId, connection)
        .then((ready) => {
          if (ready) {
            this.instanceReadyUntil.set(key, Date.now() + OPENCODE_INSTANCE_READY_TTL_MS);
          } else {
            this.instanceReadyUntil.delete(key);
          }

          return ready;
        })
        .finally(() => this.instanceChecks.delete(key));
      this.instanceChecks.set(key, pending);
    }

    return pending;
  }

  async waitForHealthy(agentId: string, containerId: string, options: AgentHealthOptions = {}): Promise<void> {
    const agent = options.password && options.timeoutMs !== undefined ? null : await this.agents.findById(agentId);
    const timeoutMs = options.timeoutMs ?? this.healthTimeoutFor(agent?.isolationLevel);
    const startedAt = Date.now();
    const password = options.password ?? agent?.assistantServerPassword;

    if (!password) {
      throw new ServiceUnavailableException(`OpenCode server password is not configured for agent ${agentId}`);
    }

    const username = OPENCODE_SETTINGS.values.serverUsername;
    const authorization = this.basicAuthHeader(username, password);
    const deadline = Date.now() + timeoutMs;

    // A (re)started server has a fresh directory instance: verify it again.
    this.instanceReadyUntil.delete(`${agentId}:${containerId}`);
    let lastError: unknown;
    let lastBaseUrl: string | undefined;

    while (Date.now() < deadline) {
      try {
        const baseUrl = await this.resolveBaseUrl(containerId);

        lastBaseUrl = baseUrl;
        const remainingMs = Math.max(1_000, deadline - Date.now());
        const response = await fetch(`${baseUrl}/global/health`, {
          headers: { Authorization: authorization },
          signal: AbortSignal.timeout(Math.min(5_000, remainingMs)),
        });

        if (response.ok) {
          const body = (await response.json()) as { healthy?: boolean };

          if (body.healthy) {
            // Logged (not debug): the time to healthy is what the isolation-level limits are sized from.
            this.logger.log(
              `OpenCode healthy for agent ${agentId} after ${Date.now() - startedAt} ms (limit ${timeoutMs} ms) at ${baseUrl}`,
            );
            // Bootstrap the directory instance right away (not awaited: lifecycle operations do not wait for it),
            // so it is owned by a request without a short timeout; prompts and status probes await the same check.
            void this.ensureInstanceReady(agentId, containerId, { baseUrl, authorization });

            return;
          }

          lastError = new Error(`Health payload missing healthy=true at ${baseUrl}`);
        } else if (response.status === 401 || response.status === 403) {
          lastError = new Error(`OpenCode health check unauthorized (${response.status}) at ${baseUrl}`);
        } else {
          lastError = new Error(`Unexpected health status ${response.status} at ${baseUrl}`);
        }
      } catch (error) {
        lastError = error;

        // The container is gone (agent deleted or recreated meanwhile): it can never become healthy.
        if (error instanceof NotFoundException) {
          break;
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const message = lastError instanceof Error ? lastError.message : 'Unknown health check error';
    const endpointHint = lastBaseUrl ? ` (last endpoint: ${lastBaseUrl})` : '';

    this.logger.error(
      `OpenCode health check failed for agent ${agentId} after ${Date.now() - startedAt} ms (limit ${timeoutMs} ms)` +
        `${endpointHint}: ${message}`,
    );

    throw new ServiceUnavailableException(`OpenCode server did not become healthy for agent ${agentId}: ${message}`);
  }

  private loadCreateClient(): Promise<CreateOpencodeClient> {
    if (!this.createClientPromise) {
      // `@opencode-ai/sdk` is ESM-only (package.json exports.import only). Webpack must not rewrite
      // this to require(); webpackIgnore keeps a native dynamic import that Node can resolve.
      // Function-form is a belt-and-suspenders fallback if a bundler still rewrites import().
      const importEsm = new Function('specifier', 'return import(specifier)') as (
        specifier: string,
      ) => Promise<{ createOpencodeClient?: CreateOpencodeClient }>;

      this.createClientPromise = importEsm('@opencode-ai/sdk').then((mod) => {
        const create = mod.createOpencodeClient;

        if (!create) {
          throw new Error('@opencode-ai/sdk did not export createOpencodeClient');
        }

        return create;
      });
    }

    return this.createClientPromise;
  }

  private basicAuthHeader(username: string, password: string): string {
    return `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
  }

  private async resolveBaseUrl(containerId: string): Promise<string> {
    return this.containers.resolveContainerHttpBaseUrl(containerId, OPENCODE_SERVER_PORT);
  }

  private async checkInstance(agentId: string, containerId: string, connection?: OpenCodeConnection): Promise<boolean> {
    try {
      const { baseUrl, authorization } = connection ?? (await this.resolveConnection(agentId, containerId));
      const base = baseUrl.replace(/\/$/, '');
      // `/mcp` is a directory-instance route (it bootstraps the instance) and also starts the MCP servers the first
      // prompt needs anyway.
      const probe = (): Promise<Response> =>
        fetch(`${base}/mcp`, {
          headers: { Authorization: authorization, Accept: 'application/json' },
          signal: AbortSignal.timeout(OPENCODE_INSTANCE_READY_TIMEOUT_MS),
        });
      let response = await probe();

      if (response.status === OPENCODE_INTERRUPTED_INSTANCE_STATUS) {
        await response.body?.cancel();
        this.logger.warn(`OpenCode instance of agent ${agentId} is stuck after an interrupted bootstrap; disposing it`);

        const disposed = await fetch(`${base}/instance/dispose`, {
          method: 'POST',
          headers: { Authorization: authorization, Accept: 'application/json' },
          signal: AbortSignal.timeout(OPENCODE_INSTANCE_DISPOSE_TIMEOUT_MS),
        });

        await disposed.body?.cancel();

        if (!disposed.ok) {
          this.logger.warn(`Disposing the OpenCode instance of agent ${agentId} failed (${disposed.status})`);

          return false;
        }

        response = await probe();

        if (response.ok) {
          this.logger.log(`OpenCode instance of agent ${agentId} recovered`);
        }
      }

      await response.body?.cancel();

      return response.ok;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.debug(`OpenCode instance check failed for agent ${agentId}: ${message}`);

      return false;
    }
  }

  private healthTimeoutFor(isolationLevel: string | null | undefined): number {
    return isolationLevel === MICROVM_ISOLATION_LEVEL
      ? OPENCODE_SETTINGS.values.microvmHealthTimeoutMs
      : OPENCODE_SETTINGS.values.healthTimeoutMs;
  }
}
