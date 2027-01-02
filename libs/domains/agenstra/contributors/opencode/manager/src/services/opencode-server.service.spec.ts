import { asServerClient, type FakeServerClient, fakeServerClient } from '../testing/opencode.testing';

import type { OpenCodeEventsService } from './opencode-events.service';
import { OpenCodeServerService } from './opencode-server.service';

describe('OpenCodeServerService', () => {
  const closeForAgent = jest.fn();
  let server: FakeServerClient;
  let service: OpenCodeServerService;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    server = fakeServerClient();
    service = new OpenCodeServerService(asServerClient(server), { closeForAgent } as unknown as OpenCodeEventsService);
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
    delete process.env['OPENCODE_SERVER_USERNAME'];
  });

  it('sets the variables of the start script in a fixed order', () => {
    expect(Object.entries(service.getServerEnvironmentVariables('pw'))).toEqual([
      ['OPENCODE_SERVER_PASSWORD', 'pw'],
      ['OPENCODE_SERVER_USERNAME', 'opencode'],
      ['OPENCODE_SERVER_HOSTNAME', '0.0.0.0'],
      ['OPENCODE_SERVER_PORT', '4096'],
    ]);
    process.env['OPENCODE_SERVER_USERNAME'] = 'other';
    expect(service.getServerEnvironmentVariables('pw')['OPENCODE_SERVER_USERNAME']).toBe('other');
  });

  it('gives connections away and drops them', async () => {
    await expect(service.getAuthorization('agent-1', 'c1')).resolves.toBe('Basic x');
    await service.waitForHealthy('agent-1', 'c1', { password: 'pw' });
    expect(server.waitForHealthy).toHaveBeenCalledWith('agent-1', 'c1', { password: 'pw' });
    service.invalidateConnections('agent-1');
    expect(server.invalidate).toHaveBeenCalledWith('agent-1');
    expect(closeForAgent).toHaveBeenCalledWith('agent-1');
  });

  it('asks for tool servers only after the instance is ready', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ agenstra: { status: 'connected' }, other: { status: 'failed' } }),
    } as Response);

    await expect(service.isToolServerConnected('agent-1', 'c1', 'agenstra')).resolves.toBe(true);
    await expect(service.isToolServerConnected('agent-1', 'c1', 'other')).resolves.toBe(false);
    await expect(service.isToolServerConnected('agent-1', 'c1', 'missing')).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://opencode/mcp',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Basic x' }) }),
    );
    expect(server.ensureInstanceReady.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);

    fetchMock.mockResolvedValue({ ok: false } as Response);
    await expect(service.isToolServerConnected('agent-1', 'c1', 'agenstra')).resolves.toBe(false);
  });
});
