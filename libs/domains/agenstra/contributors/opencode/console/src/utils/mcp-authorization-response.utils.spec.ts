import { parseMcpAuthorizationResponse } from './mcp-authorization-response.utils';

describe('parseMcpAuthorizationResponse', () => {
  it('reads code, state and iss from the full redirect address', () => {
    expect(
      parseMcpAuthorizationResponse(
        ' https://agenstra.example.com:3100/clients/c/agents/a/opencode/mcp/linear/oauth/callback?exp=1&sig=ab&code=c%2B1&state=s1&iss=https%3A%2F%2Fauth.example.com ',
      ),
    ).toEqual({ ok: true, code: 'c+1', state: 's1', iss: 'https://auth.example.com' });
  });

  it('accepts the query string alone and an absent iss', () => {
    expect(parseMcpAuthorizationResponse('?code=c1&state=s1')).toEqual({ ok: true, code: 'c1', state: 's1' });
    expect(parseMcpAuthorizationResponse('code=c1&state=s1')).toEqual({ ok: true, code: 'c1', state: 's1' });
  });

  it('reports a denied authorization with its description', () => {
    expect(
      parseMcpAuthorizationResponse('http://127.0.0.1:19876/cb?error=access_denied&error_description=User%20cancelled'),
    ).toEqual({ ok: false, reason: 'denied', detail: 'User cancelled' });
    expect(parseMcpAuthorizationResponse('?error=access_denied&state=s1')).toEqual({
      ok: false,
      reason: 'denied',
      detail: 'access_denied',
    });
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['https://auth.example.com/callback?code=c1', 'missing'],
    ['https://auth.example.com/callback?state=s1', 'missing'],
    ['code=c1&state=s1&state=s2', 'missing'],
    ['code=c1&code=c2&state=s1', 'missing'],
    ['code=c1&state=s1&iss=a&iss=b', 'missing'],
    ['http://[invalid', 'missing'],
  ])('rejects %p as %p', (input, reason) => {
    expect(parseMcpAuthorizationResponse(input)).toEqual({ ok: false, reason });
  });
});
