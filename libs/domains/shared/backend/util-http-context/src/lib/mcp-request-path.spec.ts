import { isMcpRequestPath, readMcpPathTenantId } from './mcp-request-path';

describe('mcp-request-path', () => {
  it.each(['/api/mcp', '/api/mcp/', '/api/mcp?x=1', '/api/mcp/acme', '/api/mcp/acme/'])('accepts %s', (path) => {
    expect(isMcpRequestPath(path)).toBe(true);
  });

  it.each(['/mcp', '/api/mcp-settings', '/api/mcp/acme/more', '/api/mcp/../users', '/api/mcp/%61', '/x/api/mcp'])(
    'rejects %s',
    (path) => {
      expect(isMcpRequestPath(path)).toBe(false);
    },
  );

  it('reads the tenant segment', () => {
    expect(readMcpPathTenantId('/api/mcp/acme?x=1')).toBe('acme');
    expect(readMcpPathTenantId('/api/mcp')).toBeUndefined();
    expect(readMcpPathTenantId('/api/users/acme')).toBeUndefined();
  });
});
