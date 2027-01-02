import { McpOAuthFlowError } from '../types/mcp-oauth.types';

import {
  buildMcpOAuthCallbackUrl,
  hashMcpOAuthState,
  mcpOAuthIssuerMatches,
  readRequestOrigin,
  requireMcpOAuthCallbackSecret,
  resolveMcpOAuthExpectedFlow,
  resolveMcpOAuthPublicBaseUrl,
  signMcpOAuthCallback,
  verifyMcpOAuthCallback,
} from './mcp-oauth-callback.utils';

describe('mcp-oauth-callback.util', () => {
  const secret = 'test-callback-secret';

  it('signs and verifies a callback token', () => {
    const { exp, sig } = signMcpOAuthCallback(
      {
        clientId: '11111111-1111-4111-8111-111111111111',
        agentId: '22222222-2222-4222-8222-222222222222',
        name: 'linear',
      },
      secret,
    );

    expect(
      verifyMcpOAuthCallback(
        {
          clientId: '11111111-1111-4111-8111-111111111111',
          agentId: '22222222-2222-4222-8222-222222222222',
          name: 'linear',
          exp,
        },
        sig,
        secret,
      ),
    ).toBe(true);
  });

  it('rejects tampered signatures and expired tokens', () => {
    const { exp, sig } = signMcpOAuthCallback(
      {
        clientId: '11111111-1111-4111-8111-111111111111',
        agentId: '22222222-2222-4222-8222-222222222222',
        name: 'linear',
        exp: Math.floor(Date.now() / 1000) + 60,
      },
      secret,
    );

    expect(
      verifyMcpOAuthCallback(
        {
          clientId: '11111111-1111-4111-8111-111111111111',
          agentId: '22222222-2222-4222-8222-222222222222',
          name: 'linear',
          exp,
        },
        `${sig}ff`,
        secret,
      ),
    ).toBe(false);

    expect(
      verifyMcpOAuthCallback(
        {
          clientId: '11111111-1111-4111-8111-111111111111',
          agentId: '22222222-2222-4222-8222-222222222222',
          name: 'linear',
          exp: Math.floor(Date.now() / 1000) - 10,
        },
        sig,
        secret,
      ),
    ).toBe(false);
  });

  it('builds a callback URL with exp and sig query params', () => {
    const url = buildMcpOAuthCallbackUrl({
      publicBaseUrl: 'http://localhost:3100',
      clientId: '11111111-1111-4111-8111-111111111111',
      agentId: '22222222-2222-4222-8222-222222222222',
      name: 'linear',
      secret,
    });

    expect(url).toContain(
      '/clients/11111111-1111-4111-8111-111111111111/agents/22222222-2222-4222-8222-222222222222/opencode/mcp/linear/oauth/callback',
    );
    expect(url).toContain('exp=');
    expect(url).toContain('sig=');
  });

  it('prefers the address that a proxy names', () => {
    const headers = { host: 'internal:3100' };

    expect(readRequestOrigin({ protocol: 'https', headers })).toEqual({ protocol: 'https', host: 'internal:3100' });
    expect(
      readRequestOrigin({
        protocol: 'http',
        headers: { ...headers, 'x-forwarded-proto': 'https, http', 'x-forwarded-host': ' agenstra.example:8443 ' },
      }),
    ).toEqual({ protocol: 'https', host: 'agenstra.example:8443' });
  });

  it('needs a configured secret', () => {
    expect(requireMcpOAuthCallbackSecret('short-secret')).toBe('short-secret');
    expect(() => requireMcpOAuthCallbackSecret(undefined)).toThrow('MCP_OAUTH_CALLBACK_SECRET is not configured');
  });

  it('prefers the configured address, then that of the request, and refuses privileged ports', () => {
    const host = { protocol: 'https', host: 'request.example:3100' };

    expect(resolveMcpOAuthPublicBaseUrl('http://controller.example:3100/', host)).toBe(
      'http://controller.example:3100',
    );
    expect(resolveMcpOAuthPublicBaseUrl(undefined, host)).toBe('https://request.example:3100');
    expect(() => resolveMcpOAuthPublicBaseUrl(undefined)).toThrow(/could not be resolved/);
    expect(() => resolveMcpOAuthPublicBaseUrl('https://controller.example')).toThrow(/non-privileged port \(got 443\)/);
  });
});

describe('MCP OAuth flow binding (state + RFC 9207 iss)', () => {
  const authorizationUrl = 'https://auth.example.com/tenant/oauth2/authorize?client_id=c&state=s-123&code_challenge=x';

  it('derives state and issuer origin from the authorization URL', () => {
    expect(resolveMcpOAuthExpectedFlow(authorizationUrl, 's-123')).toEqual({
      state: 's-123',
      issuerOrigin: 'https://auth.example.com',
    });
    expect(resolveMcpOAuthExpectedFlow(authorizationUrl)).toEqual({
      state: 's-123',
      issuerOrigin: 'https://auth.example.com',
    });
    expect(resolveMcpOAuthExpectedFlow('https://auth.example.com:8443/authorize', 'only-reported')).toEqual({
      state: 'only-reported',
      issuerOrigin: 'https://auth.example.com:8443',
    });
  });

  it.each([
    ['not a url', 's', /invalid MCP authorization URL/],
    ['javascript:alert(1)', 's', /unsupported MCP authorization URL/],
    ['https://user:pw@auth.example.com/authorize?state=s', 's', /unsupported MCP authorization URL/],
    [authorizationUrl, 'other-state', /does not match/],
    ['https://auth.example.com/authorize', undefined, /did not return an OAuth state/],
    ['https://auth.example.com/authorize', '   ', /did not return an OAuth state/],
    ['https://auth.example.com/authorize', 'x'.repeat(2049), /oversized/],
  ])('rejects %s / %s', (url, state, message) => {
    expect(() => resolveMcpOAuthExpectedFlow(url, state)).toThrow(McpOAuthFlowError);
    expect(() => resolveMcpOAuthExpectedFlow(url, state)).toThrow(message);
  });

  it('hashes state with SHA-256', () => {
    expect(hashMcpOAuthState('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it.each([
    ['https://auth.example.com', true],
    ['https://auth.example.com/tenant/v2.0', true],
    ['https://auth.example.com/', true],
    ['https://evil.example.com', false],
    ['https://auth.example.com.evil.com', false],
    ['http://auth.example.com', false],
    ['https://auth.example.com:444', false],
    ['https://auth.example.com/?x=1', false],
    ['https://auth.example.com/#f', false],
    ['https://u:p@auth.example.com', false],
    ['', false],
    ['auth.example.com', false],
    ['ftp://auth.example.com', false],
  ])('iss %s matches https://auth.example.com: %s', (iss, expected) => {
    expect(mcpOAuthIssuerMatches(iss, 'https://auth.example.com')).toBe(expected);
  });

  it('accepts a local http issuer only for an http authorization endpoint', () => {
    expect(mcpOAuthIssuerMatches('http://localhost:8080/realms/x', 'http://localhost:8080')).toBe(true);
    expect(mcpOAuthIssuerMatches('http://localhost:8080/realms/x', 'https://localhost:8080')).toBe(false);
  });
});
