import { OpencodeManagerClientService } from './opencode-manager-client.service';

describe('OpencodeManagerClientService', () => {
  const requestForAgent = jest.fn();
  const service = new OpencodeManagerClientService({ requestForAgent });
  const label = 'OpenCode config proxy';

  beforeEach(() => requestForAgent.mockReset());

  it('reads and writes the configuration of an environment', async () => {
    requestForAgent.mockResolvedValue({ config: {} });

    await service.get('c', 'a');
    await service.put('c', 'a', { config: { model: 'x/y' } });
    await service.listAgents('c', 'a');
    await service.listCommands('c', 'a');

    expect(requestForAgent.mock.calls).toEqual([
      ['c', 'a', { method: 'GET', path: 'opencode/config', label }],
      ['c', 'a', { method: 'PUT', path: 'opencode/config', data: { config: { model: 'x/y' } }, label }],
      ['c', 'a', { method: 'GET', path: 'opencode/config/agents', label }],
      ['c', 'a', { method: 'GET', path: 'opencode/config/commands', label }],
    ]);
  });

  it('encodes the names of MCP servers', async () => {
    await service.listMcpStatuses('c', 'a');
    await service.startMcpAuth('c', 'a', 'io/files', 'https://cb');
    await service.startMcpAuth('c', 'a', 'linear');
    await service.completeMcpAuth('c', 'a', 'io/files', 'code');
    await service.removeMcpAuth('c', 'a', 'io/files');

    expect(requestForAgent.mock.calls.map(([, , request]) => request)).toEqual([
      { method: 'GET', path: 'opencode/mcp', label },
      { method: 'POST', path: 'opencode/mcp/io%2Ffiles/auth', data: { redirectUri: 'https://cb' }, label },
      { method: 'POST', path: 'opencode/mcp/linear/auth', data: {}, label },
      { method: 'POST', path: 'opencode/mcp/io%2Ffiles/auth/callback', data: { code: 'code' }, label },
      { method: 'DELETE', path: 'opencode/mcp/io%2Ffiles/auth', label },
    ]);
  });

  it('sends the policy only when there is one', async () => {
    requestForAgent.mockResolvedValue({ ok: true });

    await service.syncEffective('c', 'a', { model: 'x/y' });
    await service.syncEffective('c', 'a', {}, { A: '1' }, { messageFilters: [] } as never);

    expect(requestForAgent.mock.calls.map(([, , request]) => [request.path, request.data])).toEqual([
      ['opencode/config/sync', { config: { model: 'x/y' }, secrets: {} }],
      ['opencode/config/sync', { config: {}, secrets: { A: '1' }, platformPolicy: { messageFilters: [] } }],
    ]);
  });

  it('passes the manager-reported unavailable models through, dropping malformed entries', async () => {
    requestForAgent.mockResolvedValueOnce({ ok: true, unavailableModels: ['opencode/glm-5-free', 42, ' '] });
    await expect(service.syncEffective('c', 'a', {})).resolves.toEqual({
      ok: true,
      unavailableModels: ['opencode/glm-5-free'],
    });

    requestForAgent.mockResolvedValueOnce({ ok: true });
    await expect(service.syncEffective('c', 'a', {})).resolves.toEqual({ ok: true, unavailableModels: undefined });
  });

  it('takes an unknown answer as a failure', async () => {
    requestForAgent.mockResolvedValueOnce('<html>');

    await expect(service.syncEffective('c', 'a', {})).resolves.toEqual({
      ok: false,
      error: 'Invalid sync response from agent manager',
    });
  });
});
