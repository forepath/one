import { ConflictException } from '@nestjs/common';

import type { AgentsRepository } from '../../repositories/agents.repository';
import type { AgentRuntimeRefreshService } from '../../services/agent-runtime-refresh.service';
import type { DockerService } from '../../services/docker.service';

import type { OpenCodeClientFactory } from './opencode-client.factory';
import { OpenCodeConfigSyncService } from './opencode-config-sync.service';
import type { OpencodeGlobalEvent } from './opencode-sdk.types';

/**
 * In-memory OpenCode worker: `PATCH /global/config` answers first and disposes the instances afterwards (like
 * OpenCode 1.19), announcing it on the global event stream.
 */
function fakeOpencode() {
  const log: string[] = [];
  const config: { mcp: Record<string, Record<string, unknown>> } = {
    mcp: { linear: { type: 'remote', url: 'https://mcp.linear.app/mcp' } },
  };
  const subscribers = new Set<(event: OpencodeGlobalEvent) => void>();
  let holdPatch: Promise<void> | undefined;
  const emit = (type: string) => {
    for (const subscriber of subscribers) {
      subscriber({ directory: 'global', payload: { type } });
    }
  };
  const client = {
    global: {
      event: async (options?: { signal?: AbortSignal }) => {
        const queue: OpencodeGlobalEvent[] = [{ directory: 'global', payload: { type: 'server.connected' } }];
        let wake: (() => void) | undefined;
        const subscriber = (event: OpencodeGlobalEvent) => {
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
  const json = (body: unknown) =>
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

describe('OpenCodeConfigSyncService config reload and MCP authorization', () => {
  const agent = { id: 'agent-1', name: 'Agent One', containerId: 'container-1', opencodeUserSecrets: null };
  const redirectUri = 'https://controller.example.com/clients/c/agents/agent-1/opencode/mcp/linear/oauth/callback';
  let opencode: ReturnType<typeof fakeOpencode>;
  let clientFactory: { reloadInstance: jest.Mock } & Record<string, jest.Mock>;
  let fetchSpy: jest.SpyInstance;
  let service: OpenCodeConfigSyncService;

  beforeEach(() => {
    opencode = fakeOpencode();
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(opencode.fetchImpl as typeof fetch);
    clientFactory = {
      invalidate: jest.fn(),
      reloadInstance: jest.fn(),
      waitForHealthy: jest.fn().mockResolvedValue(undefined),
      getClient: jest.fn().mockResolvedValue(opencode.client),
      resolveConnection: jest.fn().mockResolvedValue({ baseUrl: 'http://opencode', authorization: 'Basic x' }),
    };
    service = new OpenCodeConfigSyncService(
      { findById: jest.fn().mockResolvedValue(agent), update: jest.fn() } as unknown as AgentsRepository,
      clientFactory as unknown as OpenCodeClientFactory,
      {
        getContainerEnvironmentMap: jest.fn().mockResolvedValue({}),
        updateContainer: jest.fn(),
        sendCommandToContainer: jest.fn().mockResolvedValue(''),
        getContainerHomeDirectory: jest.fn().mockResolvedValue('/home/agenstra'),
        getEnvironmentApplyStrategy: jest.fn().mockResolvedValue('restart'),
      } as unknown as DockerService,
      undefined,
      {
        invalidateConnections: jest.fn(),
        waitForHealthy: jest.fn().mockResolvedValue(true),
        reattachWatchers: jest.fn(),
        restoreGitCredentials: jest.fn(),
      } as unknown as AgentRuntimeRefreshService,
    );
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    delete process.env['OPENCODE_AGENT_OPERATION_WAIT_MS'];
  });

  it('starts the authorization only after OpenCode disposed the instance that still had the old redirect URI', async () => {
    const started = await service.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log).toEqual(['patch', 'disposed', 'auth']);
    expect(new URL(started.authorizationUrl).searchParams.get('redirect_uri')).toBe(redirectUri);
    expect(clientFactory.reloadInstance).toHaveBeenCalledWith('agent-1', 'container-1');
  });

  it('does not wait when the redirect URI is already in place (OpenCode keeps its instances)', async () => {
    opencode.config.mcp['linear']['oauth'] = { redirectUri };

    await service.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log).toEqual(['patch', 'auth']);
    expect(clientFactory.reloadInstance).not.toHaveBeenCalled();
  });

  it('rejects inherited object keys as MCP server names', async () => {
    await expect(service.startMcpAuth(agent.id, '__proto__', redirectUri)).rejects.toThrow(
      "MCP server '__proto__' is not present in the OpenCode worker config",
    );
    expect(opencode.log).toEqual([]);
  });

  it('waits for the reload after a config sync that changed the worker config', async () => {
    const result = await service.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    expect(result).toEqual({ ok: true });
    expect(opencode.log).toEqual(['patch', 'disposed']);
    expect(clientFactory.reloadInstance).toHaveBeenCalledTimes(1);
  });

  it('reports whitelisted models the reloaded OpenCode does not offer (deprecated ones are dropped)', async () => {
    fetchSpy.mockImplementation((async (url: string | URL | Request, init?: RequestInit) => {
      if (new URL(String(url)).pathname === '/config/providers') {
        opencode.log.push('providers');

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () =>
            JSON.stringify({
              providers: [
                { id: 'opencode', models: { 'deepseek-v4.1-flash-free': { id: 'deepseek-v4.1-flash-free' } } },
              ],
            }),
        } as unknown as Response;
      }

      return opencode.fetchImpl(url, init);
    }) as typeof fetch);

    const result = await service.syncEffective(
      agent.id,
      {
        model_allow: ['opencode/deepseek-v4.1-flash-free', 'opencode/glm-5-free'],
        mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } },
      },
      {},
    );

    expect(result).toEqual({ ok: true, unavailableModels: ['opencode/glm-5-free'] });
    // Checked on the reloaded instance, not the one that still had the previous config.
    expect(opencode.log).toEqual(['patch', 'disposed', 'providers']);
  });

  it('does not fail the sync when the offered-models check fails', async () => {
    fetchSpy.mockImplementation((async (url: string | URL | Request, init?: RequestInit) => {
      if (new URL(String(url)).pathname === '/config/providers') {
        return { ok: false, status: 500, statusText: 'boom', text: async () => 'boom' } as unknown as Response;
      }

      return opencode.fetchImpl(url, init);
    }) as typeof fetch);

    await expect(service.syncEffective(agent.id, { model_allow: ['opencode/glm-5-free'] }, {})).resolves.toEqual({
      ok: true,
    });
  });

  it('runs an authorization call after a config sync of the same agent that is still running', async () => {
    const releasePatch = opencode.holdNextPatch();
    const sync = service.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    const start = service.startMcpAuth(agent.id, 'linear', redirectUri);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(opencode.log).toEqual(['patch']);
    releasePatch();
    await sync;
    await start;
    expect(opencode.log).toEqual(['patch', 'disposed', 'patch', 'disposed', 'auth']);
  });

  it('refuses an authorization call with 409 when a running sync takes longer than the wait limit', async () => {
    process.env['OPENCODE_AGENT_OPERATION_WAIT_MS'] = '1000';
    const releasePatch = opencode.holdNextPatch();
    const sync = service.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    await expect(service.completeMcpAuth(agent.id, 'linear', 'code-1')).rejects.toBeInstanceOf(ConflictException);
    expect(opencode.log).not.toContain('callback');
    releasePatch();
    await expect(sync).resolves.toEqual({ ok: true });
  });

  it('goes on without waiting when the global event stream is unavailable', async () => {
    clientFactory.getClient.mockResolvedValue({});

    await service.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log[0]).toBe('patch');
    expect(opencode.log).toContain('auth');
    expect(clientFactory.reloadInstance).toHaveBeenCalled();
  });
});
