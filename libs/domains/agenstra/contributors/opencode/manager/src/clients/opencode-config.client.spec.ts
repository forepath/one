import { asServerClient, fakeOpencode, type FakeServerClient, fakeServerClient } from '../testing/opencode.testing';

import { OpenCodeConfigClient } from './opencode-config.client';

describe('OpenCodeConfigClient', () => {
  let fetchMock: jest.SpyInstance;
  let server: FakeServerClient;
  let client: OpenCodeConfigClient;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
    server = fakeServerClient();
    client = new OpenCodeConfigClient(asServerClient(server));
  });

  afterEach(() => {
    fetchMock.mockRestore();
    delete process.env['OPENCODE_CONFIG_RELOAD_TIMEOUT_MS'];
  });

  const answer = (status: number, text: string) =>
    fetchMock.mockResolvedValue({ ok: status < 300, status, statusText: 'Status', text: async () => text } as Response);

  it('reads JSON with the credentials of the server; empty answers are nothing', async () => {
    answer(200, '{"a":1}');
    await expect(client.fetchJson('a1', 'c1', '/x', { method: 'GET' })).resolves.toEqual({ a: 1 });
    expect(fetchMock.mock.calls[0][0]).toBe('http://opencode/x');
    expect((fetchMock.mock.calls[0][1].headers as Headers).get('Authorization')).toBe('Basic x');
    answer(200, '');
    await expect(client.fetchJson('a1', 'c1', '/x', {})).resolves.toBeUndefined();
  });

  it('reports refused requests', async () => {
    answer(400, 'bad');
    await expect(client.fetchJson('a1', 'c1', '/x', {})).rejects.toThrow('OpenCode MCP request failed (400): bad');
    await expect(client.patchGlobalConfig('a1', 'c1', {}, {})).resolves.toEqual({
      ok: false,
      status: 400,
      statusText: 'Status',
      bodyText: 'bad',
    });
  });

  it('returns after the old instances are gone, and keeps them when nothing has changed', async () => {
    const opencode = fakeOpencode();
    const copyOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

    server.getClient.mockResolvedValue(opencode.client);
    fetchMock.mockImplementation(opencode.fetchImpl as typeof fetch);

    const before = copyOf(opencode.config);
    const change = { mcp: { notion: { type: 'remote' } } };

    await expect(client.patchGlobalConfig('a1', 'c1', change, before)).resolves.toMatchObject({ ok: true });
    expect(opencode.log).toEqual(['patch', 'disposed']);
    expect(server.reloadInstance).toHaveBeenCalledTimes(1);

    await client.patchGlobalConfig('a1', 'c1', change, copyOf(opencode.config));
    expect(server.reloadInstance).toHaveBeenCalledTimes(1);
  });
});
