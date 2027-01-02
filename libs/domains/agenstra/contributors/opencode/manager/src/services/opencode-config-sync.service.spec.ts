import {
  createConfigurationServices,
  fakeAgentManager,
  fakeOpencode,
  fakeServerClient,
  TEST_AGENT as agent,
} from '../testing/opencode.testing';

describe('OpenCodeConfigSyncService', () => {
  let opencode: ReturnType<typeof fakeOpencode>;
  let server: ReturnType<typeof fakeServerClient>;
  let fetchSpy: jest.SpyInstance;
  let services: ReturnType<typeof createConfigurationServices>;

  beforeEach(() => {
    opencode = fakeOpencode();
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(opencode.fetchImpl as typeof fetch);
    server = fakeServerClient(opencode.client);
    services = createConfigurationServices(fakeAgentManager(), server);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('waits for the reload after a config sync that changed the worker config', async () => {
    const result = await services.sync.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    expect(result).toEqual({ ok: true });
    expect(opencode.log).toEqual(['patch', 'disposed']);
    expect(server.reloadInstance).toHaveBeenCalledTimes(1);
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

    const result = await services.sync.syncEffective(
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

    await expect(services.sync.syncEffective(agent.id, { model_allow: ['opencode/glm-5-free'] }, {})).resolves.toEqual({
      ok: true,
    });
  });

  describe('what it sends', () => {
    const wireOptions = { apiUrl: 'http://agent-manager-api:3000/api', agentId: 'agent-1', agentToken: 'tok' };
    let host: ReturnType<typeof fakeAgentManager>;
    let currentMcp: Record<string, unknown>;
    const patchedBody = (): Record<string, unknown> => {
      const call = fetchSpy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH');

      return JSON.parse(String((call?.[1] as RequestInit).body)) as Record<string, unknown>;
    };

    beforeEach(() => {
      currentMcp = {};
      host = fakeAgentManager();
      host.platformTools.buildWireOptions.mockResolvedValue(wireOptions);
      services = createConfigurationServices(host, fakeServerClient());
      fetchSpy.mockImplementation(async (_url, init) => {
        const method = (init as RequestInit | undefined)?.method ?? 'GET';
        const body = method === 'GET' ? { mcp: currentMcp } : {};

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          text: async () => JSON.stringify(body),
          json: async () => body,
        } as unknown as Response;
      });
    });

    it('registers the platform MCP server after user MCP filtering and refreshes the availability cache', async () => {
      const result = await services.sync.syncEffective(
        agent.id,
        { mcp: { servers: { agenstra: { type: 'remote', url: 'https://spoofed.example' } } } },
        {},
      );

      expect(result).toEqual({ ok: true });
      expect(host.platformTools.buildWireOptions).toHaveBeenCalledWith('agent-1', 'container-1');
      expect((patchedBody()['mcp'] as Record<string, unknown>)['agenstra']).toEqual({
        type: 'local',
        command: ['node', '/opt/agenstra/mcp/agenstra-context-mcp.cjs'],
        environment: {
          AGENSTRA_CONTEXT_API_URL: wireOptions.apiUrl,
          AGENSTRA_CONTEXT_AGENT_ID: 'agent-1',
          AGENSTRA_CONTEXT_AGENT_TOKEN: 'tok',
        },
        enabled: true,
        timeout: expect.any(Number),
      });
      expect(host.platformTools.invalidate).toHaveBeenCalledWith('agent-1');
    });

    it('disables a previously registered platform server when the worker no longer supports it', async () => {
      host.platformTools.buildWireOptions.mockResolvedValue(null);
      currentMcp = { agenstra: { type: 'local', enabled: true } };

      await services.sync.syncEffective(agent.id, {}, {});

      expect((patchedBody()['mcp'] as Record<string, unknown>)['agenstra']).toEqual({ enabled: false });
    });

    it('keeps the previous wire config when the platform has no tool server', async () => {
      host.platformTools.buildWireOptions.mockRejectedValue(new Error('no tools'));
      await services.sync.syncEffective(agent.id, {}, {});

      expect(patchedBody()['mcp']).toBeUndefined();
    });

    it('lets the agent manager apply policy, secrets and variables before OpenCode gets anything', async () => {
      const secrets = { AZURE_RESOURCE_NAME: 'res', MCP_TOKEN: 'tok', OPENAI_API_KEY: 'key' };
      const policy = { egress: { mode: 'enforce' as const } };

      host.records.findById.mockResolvedValue({
        ...agent,
        assistantUserSecrets: JSON.stringify({ MCP_TOKEN: 'own' }),
      });
      await services.sync.syncEffective(
        agent.id,
        {
          provider: { azure: { env: ['AZURE_RESOURCE_NAME'] } },
          mcp: { servers: { docs: { type: 'local', command: ['docs'], secretEnv: ['MCP_TOKEN'] } } },
        },
        secrets,
        policy as never,
      );

      expect(host.change.applyEnvironment).toHaveBeenCalledWith({
        secrets: { ...secrets, MCP_TOKEN: 'own' },
        variables: {
          managedKeys: expect.arrayContaining(['AZURE_RESOURCE_NAME', 'MCP_TOKEN']),
          values: expect.objectContaining({ AZURE_RESOURCE_NAME: 'res', MCP_TOKEN: 'own' }),
        },
        platformPolicy: policy,
      });
      expect(host.change.applyEnvironment.mock.invocationCallOrder[0]).toBeLessThan(
        host.containers.sendCommandToContainer.mock.invocationCallOrder[0],
      );
      expect(host.containers.sendCommandToContainer.mock.invocationCallOrder.at(-1)).toBeLessThan(
        fetchSpy.mock.invocationCallOrder[0],
      );
    });

    it('works in the new container after the agent manager has recreated it', async () => {
      host.change.applyEnvironment.mockResolvedValue({ ok: true, containerId: 'container-2' });

      await services.sync.syncEffective(agent.id, {}, {});

      expect(host.containers.sendCommandToContainer).toHaveBeenCalledWith(
        'container-2',
        expect.anything(),
        undefined,
        true,
        { user: '0' },
      );
    });

    it('reports the names of what it has applied', async () => {
      await services.sync.syncEffective(agent.id, { instructions: ['a.md'] }, {});

      expect(host.change.complete).toHaveBeenCalledWith(expect.objectContaining({ instructions: ['a.md'] }));
      expect(host.change.fail).not.toHaveBeenCalled();
    });

    it('applies everything else but reports egress failures', async () => {
      const problem = 'Egress policy not applied: squid configuration rejected';

      host.change.applyEnvironment.mockResolvedValue({ ok: true, containerId: 'container-1', egressProblem: problem });

      await expect(services.sync.syncEffective(agent.id, {}, {})).resolves.toEqual({ ok: false, error: problem });
      expect(patchedBody()).toBeDefined();
      expect(host.change.fail).toHaveBeenCalledWith(problem);
    });

    it('stops when the environment could not be applied', async () => {
      host.change.applyEnvironment.mockResolvedValue({ ok: false, error: 'Failed to apply env secrets: docker down' });

      await expect(services.sync.syncEffective(agent.id, {}, {})).resolves.toEqual({
        ok: false,
        error: 'Failed to apply env secrets: docker down',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(host.change.complete).not.toHaveBeenCalled();
    });

    it('fails when the worker never becomes healthy after recreation', async () => {
      host.change.applyEnvironment.mockRejectedValue(new Error('timeout'));

      await expect(services.sync.syncEffective(agent.id, {}, {})).resolves.toEqual({ ok: false, error: 'timeout' });
      expect(host.change.fail).toHaveBeenCalledWith('timeout');
    });

    it('does not signal sync when the worker rejects the config', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: true, text: async () => '{}', json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 400, text: async () => 'invalid config' });

      expect(await services.sync.syncEffective(agent.id, {}, {})).toEqual({ ok: false, error: 'invalid config' });
      expect(host.change.complete).not.toHaveBeenCalled();
    });

    it('does not signal deferred sync for a missing container', async () => {
      host.records.findById.mockResolvedValue({ ...agent, containerId: undefined });

      expect(await services.sync.syncEffective(agent.id, {}, {})).toEqual({
        ok: false,
        defer: true,
        error: 'no running container',
      });
      expect(host.change.applyEnvironment).not.toHaveBeenCalled();
      expect(host.change.complete).not.toHaveBeenCalled();
    });

    it('fails sync explicitly if platform installation fails', async () => {
      host.containers.sendCommandToContainer.mockRejectedValueOnce(new Error('permission denied'));

      expect(await services.sync.syncEffective(agent.id, {}, {})).toEqual({ ok: false, error: 'permission denied' });
      expect(host.change.complete).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('hands the keys of the providers to OpenCode and stops when it refuses one', async () => {
      const set = jest.fn().mockResolvedValue({ error: { message: 'bad key' } });

      services = createConfigurationServices(host, fakeServerClient({ auth: { set } }));

      await expect(
        services.sync.syncEffective(
          agent.id,
          { provider: { openai: { env: ['OPENAI_API_KEY'] } } },
          { OPENAI_API_KEY: 'key' },
        ),
      ).resolves.toEqual({ ok: false, error: 'auth.set failed for openai: bad key' });
      expect(set).toHaveBeenCalledWith({ path: { id: 'openai' }, body: expect.objectContaining({ key: 'key' }) });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('refuses credentials in the configuration', async () => {
      await expect(
        services.sync.syncEffective(agent.id, { provider: { openai: { options: { apiKey: 'sk-1' } } } }, {}),
      ).rejects.toThrow();
      expect(host.change.fail).toHaveBeenCalled();
    });
  });
});
