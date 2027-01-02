import type {
  AgentConfigurationChange,
  AgentEnvironmentChange,
  AgentEnvironmentChangeResult,
  AgentRecord,
} from '@forepath/agenstra/backend/util-contributor-host';

import { OpenCodeConfigClient } from '../clients/opencode-config.client';
import type { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OpenCodeCatalogService } from '../services/opencode-catalog.service';
import { OpenCodeConfigSyncService } from '../services/opencode-config-sync.service';
import { OpenCodeConfigurationService } from '../services/opencode-configuration.service';
import { OpenCodeMcpService } from '../services/opencode-mcp.service';
import { OpenCodeOperationsService } from '../services/opencode-operations.service';
import { OpenCodeSkillsService } from '../services/opencode-skills.service';
import type { OpencodeGlobalEvent } from '../types/opencode-sdk.types';

export const TEST_AGENT: AgentRecord = {
  id: 'agent-1',
  name: 'Agent One',
  containerId: 'container-1',
  assistantUserSecrets: null,
};

type Mocked<K extends string> = Record<K, jest.Mock>;

interface FakeAgentManager {
  records: Mocked<'findById' | 'update' | 'findAssistantSessionId' | 'saveAssistantSession' | 'clearAssistantSession'>;
  containers: Mocked<'sendCommandToContainer' | 'resolveContainerHttpBaseUrl'>;
  change: { applyEnvironment: jest.Mock<Promise<AgentEnvironmentChangeResult>, [AgentEnvironmentChange]> } & Mocked<
    Exclude<keyof AgentConfigurationChange, 'applyEnvironment'>
  >;
  platformTools: Mocked<'buildWireOptions' | 'invalidate'>;
  egress: Mocked<'describeAgent'>;
}

/** The agent manager as contributors see it. */
export function fakeAgentManager(): FakeAgentManager {
  return {
    records: {
      findById: jest.fn().mockResolvedValue(TEST_AGENT),
      update: jest.fn(async (_id: string, patch: object) => ({ ...TEST_AGENT, ...patch })),
      findAssistantSessionId: jest.fn().mockResolvedValue(null),
      saveAssistantSession: jest.fn().mockResolvedValue(undefined),
      clearAssistantSession: jest.fn().mockResolvedValue(undefined),
    },
    containers: {
      sendCommandToContainer: jest.fn().mockResolvedValue(''),
      resolveContainerHttpBaseUrl: jest.fn().mockResolvedValue('http://worker:4096'),
    },
    change: {
      applyEnvironment: jest.fn().mockResolvedValue({ ok: true, containerId: 'container-1' }),
      complete: jest.fn(),
      fail: jest.fn(),
    },
    platformTools: { buildWireOptions: jest.fn().mockResolvedValue(null), invalidate: jest.fn() },
    egress: { describeAgent: jest.fn().mockResolvedValue({ status: 'inactive' }) },
  };
}

export type FakeServerClient = Mocked<
  'ensureInstanceReady' | 'getClient' | 'invalidate' | 'reloadInstance' | 'resolveConnection' | 'waitForHealthy'
>;

export function fakeServerClient(client: unknown = {}): FakeServerClient {
  return {
    ensureInstanceReady: jest.fn().mockResolvedValue(true),
    getClient: jest.fn().mockResolvedValue(client),
    invalidate: jest.fn(),
    reloadInstance: jest.fn(),
    resolveConnection: jest.fn().mockResolvedValue({ baseUrl: 'http://opencode', authorization: 'Basic x' }),
    waitForHealthy: jest.fn().mockResolvedValue(undefined),
  };
}

export const asServerClient = (server: FakeServerClient): OpenCodeServerClient =>
  server as unknown as OpenCodeServerClient;

interface ConfigurationServices {
  configClient: OpenCodeConfigClient;
  operations: OpenCodeOperationsService;
  catalog: OpenCodeCatalogService;
  skills: OpenCodeSkillsService;
  sync: OpenCodeConfigSyncService;
  configuration: OpenCodeConfigurationService;
  mcp: OpenCodeMcpService;
}

/** The services around the configuration, as the contributor connects them. */
export function createConfigurationServices(host: FakeAgentManager, server: FakeServerClient): ConfigurationServices {
  const configClient = new OpenCodeConfigClient(asServerClient(server));
  const operations = new OpenCodeOperationsService({ register: jest.fn() });
  const catalog = new OpenCodeCatalogService(host.records, asServerClient(server), configClient);
  const skills = new OpenCodeSkillsService(host.containers);

  return {
    configClient,
    operations,
    catalog,
    skills,
    sync: new OpenCodeConfigSyncService(
      host.records,
      { begin: () => host.change },
      host.platformTools,
      asServerClient(server),
      configClient,
      operations,
      skills,
      catalog,
    ),
    configuration: new OpenCodeConfigurationService(host.records, host.egress),
    mcp: new OpenCodeMcpService(host.records, configClient, operations),
  };
}

interface FakeOpencode {
  log: string[];
  config: { mcp: Record<string, Record<string, unknown>> };
  client: unknown;
  fetchImpl: (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** The next change waits until the returned function is called. */
  holdNextPatch: () => () => void;
}

/**
 * In-memory OpenCode worker: `PATCH /global/config` answers first and disposes the instances afterwards (like
 * OpenCode 1.19), announcing it on the global event stream.
 */
export function fakeOpencode(): FakeOpencode {
  const log: string[] = [];
  const config: { mcp: Record<string, Record<string, unknown>> } = {
    mcp: { linear: { type: 'remote', url: 'https://mcp.linear.app/mcp' } },
  };
  const subscribers = new Set<(event: OpencodeGlobalEvent) => void>();
  let holdPatch: Promise<void> | undefined;
  const emit = (type: string): void => {
    for (const subscriber of subscribers) {
      subscriber({ directory: 'global', payload: { type } });
    }
  };
  const client = {
    global: {
      event: async (options?: { signal?: AbortSignal }) => {
        const queue: OpencodeGlobalEvent[] = [{ directory: 'global', payload: { type: 'server.connected' } }];
        let wake: (() => void) | undefined;
        const subscriber = (event: OpencodeGlobalEvent): void => {
          queue.push(event);
          wake?.();
        };

        subscribers.add(subscriber);
        options?.signal?.addEventListener('abort', () => {
          subscribers.delete(subscriber);
          wake?.();
        });

        async function* stream(): AsyncGenerator<OpencodeGlobalEvent> {
          while (!options?.signal?.aborted) {
            const next = queue.shift();

            if (next) {
              yield next;
              continue;
            }

            await new Promise<void>((resolve) => (wake = resolve));
          }
        }

        return { stream: stream() };
      },
    },
  };
  const json = (body: unknown): Response =>
    ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify(body),
      json: async () => body,
      body: { cancel: async () => undefined },
    }) as unknown as Response;
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? 'GET';

    if (path === '/global/config' && method === 'GET') {
      return json(structuredClone(config));
    }

    if (path === '/global/config' && method === 'PATCH') {
      const patch = JSON.parse(String(init?.body)) as { mcp?: Record<string, Record<string, unknown>> };
      const before = JSON.stringify(config);

      for (const [name, entry] of Object.entries(patch.mcp ?? {})) {
        config.mcp[name] = { ...(config.mcp[name] ?? {}), ...entry };
      }

      log.push('patch');
      await holdPatch;

      if (JSON.stringify(config) !== before) {
        // Disposal runs after the response (forked in OpenCode).
        setTimeout(() => {
          log.push('disposed');
          emit('global.disposed');
        }, 30);
      }

      return json(config);
    }

    if (path === '/mcp/linear/auth' && method === 'POST') {
      log.push('auth');
      const redirectUri = (config.mcp['linear']['oauth'] as { redirectUri?: string } | undefined)?.redirectUri;

      return json({
        authorizationUrl: `https://linear.app/oauth/authorize?state=s1&redirect_uri=${encodeURIComponent(redirectUri ?? 'http://127.0.0.1:19876/mcp/oauth/callback')}`,
        oauthState: 's1',
      });
    }

    if (path === '/mcp/linear/auth/callback' && method === 'POST') {
      log.push('callback');

      return json({ status: 'connected' });
    }

    return json({});
  };

  return {
    log,
    config,
    client,
    fetchImpl,
    holdNextPatch(): () => void {
      let release!: () => void;

      holdPatch = new Promise<void>((resolve) => (release = resolve));

      return () => {
        holdPatch = undefined;
        release();
      };
    },
  };
}
