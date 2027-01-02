import { toMcpServerDto, toMcpServerFromRegistry, toMcpServerSearchDocument } from './opencode-mcp-servers.utils';

describe('MCP servers', () => {
  const registry = (status: string) => ({
    'io.modelcontextprotocol.registry/official': { status, publishedAt: '2026-01-01T00:00:00Z', updatedAt: ' ' },
  });

  it('fills gaps in the answer of the registry', () => {
    expect(toMcpServerFromRegistry({ server: { name: ' io.example/fs ' } })).toEqual({
      name: 'io.example/fs',
      title: 'io.example/fs',
      description: 'io.example/fs',
      version: '0.0.0',
      status: 'active',
      packages: [],
      remotes: [],
    });
  });

  it('cuts texts to the sizes of the columns', () => {
    const server = toMcpServerFromRegistry({
      server: {
        name: 'n'.repeat(300),
        title: 't'.repeat(300),
        description: 'd'.repeat(600),
        websiteUrl: 'w'.repeat(2000),
      },
      _meta: registry('deprecated'),
    });

    expect(server).toMatchObject({ status: 'deprecated', publishedAt: '2026-01-01T00:00:00Z' });
    expect([server?.name, server?.title, server?.description, server?.websiteUrl].map((text) => text?.length)).toEqual([
      200, 256, 512, 1024,
    ]);
    expect(server).not.toHaveProperty('registryUpdatedAt');
  });

  it('leaves out deleted servers and those without a name', () => {
    expect(toMcpServerFromRegistry({ server: { name: 'a' }, _meta: registry('deleted') })).toBeNull();
    expect(toMcpServerFromRegistry({ server: {} })).toBeNull();
    expect(toMcpServerFromRegistry({})).toBeNull();
  });

  it('shows only the columns that are filled', () => {
    const row = {
      name: 'a',
      title: 'A',
      description: 'Files',
      version: '1.0.0',
      status: 'active',
      websiteUrl: null,
      packages: null,
      remotes: [{ type: 'sse' }],
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    expect(toMcpServerDto(row as never)).toEqual({
      name: 'a',
      title: 'A',
      description: 'Files',
      version: '1.0.0',
      status: 'active',
      packages: [],
      remotes: [{ type: 'sse' }],
      publishedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(toMcpServerSearchDocument(row as never)).toMatchObject({
      id: 'a',
      entityType: 'opencode-mcp-servers',
      instanceScoped: true,
      searchableText: 'a A Files 1.0.0 active',
    });
  });
});
