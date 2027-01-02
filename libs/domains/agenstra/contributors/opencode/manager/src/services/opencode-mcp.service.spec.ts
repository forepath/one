import { ConflictException } from '@nestjs/common';

import {
  createConfigurationServices,
  fakeAgentManager,
  fakeOpencode,
  fakeServerClient,
  TEST_AGENT as agent,
} from '../testing/opencode.testing';

describe('OpenCodeMcpService', () => {
  const redirectUri = 'https://controller.example.com/clients/c/agents/agent-1/opencode/mcp/linear/oauth/callback';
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
    delete process.env['OPENCODE_AGENT_OPERATION_WAIT_MS'];
  });

  it('starts the authorization only after OpenCode disposed the instance that still had the old redirect URI', async () => {
    const started = await services.mcp.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log).toEqual(['patch', 'disposed', 'auth']);
    expect(new URL(started.authorizationUrl).searchParams.get('redirect_uri')).toBe(redirectUri);
    expect(server.reloadInstance).toHaveBeenCalledWith('agent-1', 'container-1');
  });

  it('does not wait when the redirect URI is already in place (OpenCode keeps its instances)', async () => {
    opencode.config.mcp['linear']['oauth'] = { redirectUri };

    await services.mcp.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log).toEqual(['patch', 'auth']);
    expect(server.reloadInstance).not.toHaveBeenCalled();
  });

  it('rejects inherited object keys as MCP server names', async () => {
    await expect(services.mcp.startMcpAuth(agent.id, '__proto__', redirectUri)).rejects.toThrow(
      "MCP server '__proto__' is not present in the OpenCode worker config",
    );
    expect(opencode.log).toEqual([]);
  });

  it('runs an authorization call after a config sync of the same agent that is still running', async () => {
    const releasePatch = opencode.holdNextPatch();
    const sync = services.sync.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    const start = services.mcp.startMcpAuth(agent.id, 'linear', redirectUri);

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
    const sync = services.sync.syncEffective(
      agent.id,
      { mcp: { servers: { notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } } } },
      {},
    );

    await expect(services.mcp.completeMcpAuth(agent.id, 'linear', 'code-1')).rejects.toBeInstanceOf(ConflictException);
    expect(opencode.log).not.toContain('callback');
    releasePatch();
    await expect(sync).resolves.toEqual({ ok: true });
  });

  it('goes on without waiting when the global event stream is unavailable', async () => {
    server.getClient.mockResolvedValue({});

    await services.mcp.startMcpAuth(agent.id, 'linear', redirectUri);

    expect(opencode.log[0]).toBe('patch');
    expect(opencode.log).toContain('auth');
    expect(server.reloadInstance).toHaveBeenCalled();
  });

  it('hides the platform server from the user-facing MCP status list', async () => {
    fetchSpy.mockImplementation(async () => {
      const body = { agenstra: { status: 'connected' }, github: { status: 'needs_auth' } };

      return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body } as Response;
    });

    await expect(services.mcp.listMcpStatuses(agent.id)).resolves.toEqual({
      servers: [{ name: 'github', status: 'needs_auth' }],
    });
  });

  it('completes and removes sign-ins', async () => {
    await expect(services.mcp.completeMcpAuth(agent.id, 'linear', 'code-1')).resolves.toEqual({
      name: 'linear',
      status: 'connected',
    });
    await expect(services.mcp.removeMcpAuth(agent.id, 'linear')).resolves.toEqual({ success: true });
    expect(fetchSpy).toHaveBeenLastCalledWith(
      'http://opencode/mcp/linear/auth',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('needs a running environment', async () => {
    const host = fakeAgentManager();
    const { mcp } = createConfigurationServices(host, server);

    host.records.findById.mockResolvedValue({ ...agent, containerId: undefined });
    await expect(mcp.listMcpStatuses(agent.id)).resolves.toEqual({ servers: [] });
    await expect(mcp.removeMcpAuth(agent.id, 'linear')).rejects.toThrow("Agent 'agent-1' is not running");
    host.records.findById.mockResolvedValue(null);
    await expect(mcp.listMcpStatuses(agent.id)).rejects.toThrow("Agent with ID 'agent-1' not found");
  });
});
