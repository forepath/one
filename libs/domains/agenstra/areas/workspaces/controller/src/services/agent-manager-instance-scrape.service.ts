import { Agent } from 'node:https';

import { type AgentManagerStatesApi, MANAGER_STATE_STORE } from '@agenstra/workspaces-api';
import { type ClientEntity, OidcClientCredentialsService } from '@forepath/identity/backend';
import {
  type InstanceDependencyHealth,
  MISSED_CHECKS_UNTIL_UNREACHABLE,
  resolveUpdateState,
  type ServiceInstanceRecord,
  type StoredServiceInstance,
  type UpdatesRedisStore,
  type WaitingLine,
} from '@forepath/shared/backend';
import { shouldRunApiHttp } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import axios, { type AxiosResponse } from 'axios';

import type { ClientPingResponseDto } from '../dto/client-ping-response.dto';
import { ClientsRepository } from '../repositories/clients.repository';
import { requestClientAccessToken } from '../utils/client-access-token.utils';
import { createClientAuthorizationHeader } from '../utils/client-authorization-header.utils';
import {
  getClientEndpointTlsPolicy,
  validateClientEndpointWithDnsOrThrow,
} from '../utils/client-endpoint-security.utils';
import { buildClientProxyRequestHeaders } from '../utils/client-proxy-request-headers.utils';

type InstanceStatusResponse = Pick<
  ServiceInstanceRecord,
  'instanceId' | 'serviceName' | 'role' | 'hostname' | 'installedVersion' | 'dependencies'
> & { waitingLines?: WaitingLine[] };

type CheckResult = Partial<StoredServiceInstance> & { answered: boolean };

const SCRAPE_INTERVAL_MS = 60_000;
/** Shorter than the interval, so that a slow manager never holds up the next round. */
const CHECK_TIMEOUT_MS = 10_000;
/** Several API processes ask the same managers. Within this time a failure counts once. */
const SAME_CHECK_MS = SCRAPE_INTERVAL_MS / 2;
const UNKNOWN_DEPENDENCIES: InstanceDependencyHealth = {
  redis: 'not_applicable',
  queue: 'not_applicable',
  database: 'unknown',
  opensearch: 'not_applicable',
};

function managerRecordId(clientId: string): string {
  return `agent-manager:${clientId}`;
}

/** What is still true while a manager does not answer. */
function storedPart(known?: ServiceInstanceRecord): Partial<StoredServiceInstance> {
  if (!known) return {};

  const { state: _state, unreachableSince: _since, waitingLines: _lines, problem: _problem, ...stored } = known;

  return stored;
}

function countMiss(known: ServiceInstanceRecord | undefined, now: string): Partial<StoredServiceInstance> {
  const missed = known?.missedChecks ?? 0;

  if (missed > 0 && known?.checkedAt && Date.parse(now) - Date.parse(known.checkedAt) < SAME_CHECK_MS) {
    return { missedChecks: missed, missedSince: known.missedSince, checkedAt: known.checkedAt };
  }

  return {
    missedChecks: Math.min(missed + 1, MISSED_CHECKS_UNTIL_UNREACHABLE),
    missedSince: (missed > 0 && known?.missedSince) || now,
    checkedAt: now,
  };
}

/** The state of every connected agent manager. The Updates page, the workspace list and the Queues page share it. */
@Injectable()
export class AgentManagerInstanceScrapeService implements AgentManagerStatesApi, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgentManagerInstanceScrapeService.name);
  private intervalHandle: NodeJS.Timeout | undefined;

  constructor(
    private readonly clientsRepository: ClientsRepository,
    @Inject(MANAGER_STATE_STORE) private readonly updatesRedisStore: UpdatesRedisStore,
    private readonly credentials: OidcClientCredentialsService,
  ) {}

  onModuleInit(): void {
    // Only the HTTP API (or all-in-one) role asks; workers/schedulers skip to avoid duplicate load.
    if (!shouldRunApiHttp()) {
      return;
    }

    this.refreshInBackground();
    this.intervalHandle = setInterval(() => this.refreshInBackground(), SCRAPE_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
    }
  }

  /** Asks every connected manager. The list comes from the workspaces, so one that does not answer stays visible. */
  async refreshRemoteInstances(): Promise<void> {
    const clients = (await this.clientsRepository.listPage(1000, 0)).filter(({ endpoint }) => endpoint?.trim());
    const known = new Map((await this.updatesRedisStore.listInstances()).map((record) => [record.instanceId, record]));
    const latestVersion = (await this.updatesRedisStore.getRelease())?.tagName ?? null;
    const connected = new Set(clients.map(({ id }) => managerRecordId(id)));

    await Promise.all([
      ...clients.map((client) => this.check(client, known.get(managerRecordId(client.id)), latestVersion)),
      ...[...known.values()]
        .filter(({ instanceId, missedChecks }) => missedChecks !== undefined && !connected.has(instanceId))
        .map(({ instanceId }) => this.updatesRedisStore.removeInstance(instanceId)),
    ]);
  }

  /** For the workspace list: the shared state if there is one, otherwise `ping` asks right now. */
  async reachability(clientId: string, ping: () => Promise<ClientPingResponseDto>): Promise<ClientPingResponseDto> {
    const known = await this.updatesRedisStore.getInstance(managerRecordId(clientId));

    if (known?.checkedAt && (known.state === 'online' || known.state === 'limited')) {
      return { reachable: true, checkedAt: known.checkedAt };
    }

    const result = await ping();

    // It is back: the other pages should not wait for the next round
    if (result.reachable && known) {
      const client = await this.clientsRepository.getById(clientId);

      await this.check(client, known, (await this.updatesRedisStore.getRelease())?.tagName ?? null);
    }

    return result;
  }

  private refreshInBackground(): void {
    this.refreshRemoteInstances().catch((error: Error) =>
      this.logger.warn(`The agent managers could not be checked: ${error.message}`),
    );
  }

  private async check(
    client: ClientEntity,
    known: ServiceInstanceRecord | undefined,
    latestVersion: string | null,
  ): Promise<void> {
    const { answered, ...result } = await this.ask(client);
    const now = new Date().toISOString();

    await this.updatesRedisStore.upsertInstance({
      serviceName: 'agent-manager',
      role: 'api',
      hostname: '',
      installedVersion: '',
      dependencies: UNKNOWN_DEPENDENCIES,
      lastHeartbeatAt: '',
      ...(answered ? {} : storedPart(known)),
      ...result,
      instanceId: managerRecordId(client.id),
      label: client.name,
      updateState: resolveUpdateState(result.installedVersion ?? known?.installedVersion ?? '', latestVersion),
      ...(answered ? { lastHeartbeatAt: now, checkedAt: now, missedChecks: 0 } : countMiss(known, now)),
    });
  }

  private async ask(client: ClientEntity): Promise<CheckResult> {
    try {
      const response = await this.request(client);

      if (response.status < 400 && response.data?.instanceId) {
        const { serviceName, role, hostname, installedVersion, dependencies, waitingLines } = response.data;

        return { answered: true, serviceName, role, hostname, installedVersion, dependencies, waitingLines };
      }

      if (response.status === 404) return { answered: true, reportsState: false };

      if (response.status === 401 || response.status === 403) {
        return { answered: true, problem: `It refuses the sign-in (HTTP ${response.status})` };
      }

      return { answered: false, problem: `HTTP ${response.status}` };
    } catch (error) {
      this.logger.debug(`Instance check failed for client ${client.id}: ${(error as Error).message}`);

      return { answered: false, problem: (error as Error).message };
    }
  }

  private async request(client: ClientEntity): Promise<AxiosResponse<InstanceStatusResponse>> {
    await validateClientEndpointWithDnsOrThrow(client.endpoint);

    const authorization = await createClientAuthorizationHeader(client, () =>
      requestClientAccessToken(client, this.credentials),
    );
    const baseUrl = client.endpoint.replace(/\/$/, '');

    return await axios.get<InstanceStatusResponse>(`${baseUrl}/api/instance-status`, {
      headers: buildClientProxyRequestHeaders({}, authorization),
      validateStatus: () => true,
      timeout: CHECK_TIMEOUT_MS,
      httpsAgent: baseUrl.startsWith('https://')
        ? new Agent({
            rejectUnauthorized: getClientEndpointTlsPolicy(this.logger).rejectUnauthorized,
          })
        : undefined,
    });
  }
}
