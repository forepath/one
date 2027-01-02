import type { Duplex } from 'node:stream';

import {
  getExchangedPatUserId,
  getInternalMcpBlockedAreas,
  getInternalMcpUserId,
  markExchangedPat,
  markInternalMcpConnection,
} from './internal-mcp-request.utils';

describe('marks of requests of the MCP server', () => {
  it('knows the user and the blocked areas only on a marked connection', () => {
    const socket = {} as Duplex;

    expect(getInternalMcpUserId({ socket })).toBeUndefined();
    expect(getInternalMcpBlockedAreas({ socket })).toEqual([]);
    expect(getInternalMcpBlockedAreas(undefined)).toEqual([]);

    markInternalMcpConnection(socket, 'user-1', ['invoices']);

    expect(getInternalMcpUserId({ socket })).toBe('user-1');
    expect(getInternalMcpBlockedAreas({ socket })).toEqual(['invoices']);
    // Somebody in the network can only send text, and text never equals the key of the mark.
    expect(Object.keys(JSON.parse(JSON.stringify(socket)))).toEqual([]);
  });

  it('remembers whose access token a request was verified with', () => {
    const request = {};

    expect(getExchangedPatUserId(request)).toBeUndefined();
    markExchangedPat(request, 'user-1');
    expect(getExchangedPatUserId(request)).toBe('user-1');
  });
});
