import { stripAllMcpRegistryClaims, stripMismatchedMcpRegistryClaims } from './mcp-registry.utils';

describe('MCP registry claims', () => {
  const entry = { type: 'remote', url: 'https://a.example' };

  it('removes claims that do not fit the key of the server', () => {
    const config = { mcp: { servers: { mine: { ...entry, registry: 'com.example/other' } } } };

    expect(stripMismatchedMcpRegistryClaims(config)).toMatchObject({ mcp: { servers: { mine: entry } } });
    expect(JSON.stringify(stripMismatchedMcpRegistryClaims(config))).not.toContain('registry');
  });

  it('removes every claim before a sync and leaves its input alone', () => {
    const config = { mcp: { servers: { mine: { ...entry, registry: 'com.example/mine' } } } };

    expect(JSON.stringify(stripAllMcpRegistryClaims(config))).not.toContain('registry');
    expect(config.mcp.servers.mine.registry).toBe('com.example/mine');
    expect(stripAllMcpRegistryClaims(null)).not.toHaveProperty('mcp');
  });
});
