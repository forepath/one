import { mapMcpStatusRecord, mapSingleMcpStatus } from './mcp-status.utils';

describe('MCP status', () => {
  it('reports unknown answers as failed', () => {
    expect(mapSingleMcpStatus('a', { status: 'needs_auth' })).toEqual({ name: 'a', status: 'needs_auth' });
    expect(mapSingleMcpStatus('a', { status: 'odd' })).toEqual({
      name: 'a',
      status: 'failed',
      error: 'Unknown MCP status: odd',
    });
    expect(mapSingleMcpStatus('a', null)).toEqual({ name: 'a', status: 'failed', error: 'Invalid MCP status payload' });
  });

  it('sorts by name and hides the server of the platform', () => {
    const connected = { status: 'connected' };

    expect(mapMcpStatusRecord({ b: connected, agenstra: connected, a: connected, ' ': connected })).toEqual([
      { name: 'a', status: 'connected' },
      { name: 'b', status: 'connected' },
    ]);
    expect(mapMcpStatusRecord(null)).toEqual([]);
  });
});
