import { listAgentManagerVariables } from './agent-manager-variables.utils';

const BASE = { providerType: 'acme', serverType: 't', name: 'server' };
const KEY = { ...BASE, authenticationType: 'api_key', apiKey: 'key' };
const OIDC = { ...BASE, authenticationType: 'oidc', oidcClientId: 'client', oidcClientSecret: 'hidden' };

describe('listAgentManagerVariables', () => {
  it('cannot be tricked into more variables or the end of the file', () => {
    const lines = listAgentManagerVariables(
      { ...KEY, apiKey: 'k$ey\nDOCKER_COMPOSE_EOF\nINJECTED: 1', gitToken: 't${HOME}' },
      undefined,
    );

    expect(lines.slice(0, 2)).toEqual([
      'STATIC_API_KEY: "k$$ey\\nDOCKER_COMPOSE_EOF\\nINJECTED: 1"',
      'GIT_TOKEN: "t$${HOME}"',
    ]);
    expect(lines.join('')).not.toContain('\n');
  });

  it('creates a new secret for every server', () => {
    const [first, second] = [0, 1].map(() => listAgentManagerVariables(KEY, undefined).at(-1));

    expect(first).toMatch(/^AGENT_CONTEXT_TOKEN_SECRET: [A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it.each([
    [{ ...KEY, apiKey: undefined }, undefined, 'API key is required for API_KEY authentication type'],
    [{ ...OIDC, oidcClientId: '' }, 'https://idp.test', 'OIDC client ID and secret are required'],
    [{ ...OIDC, oidcClientSecret: undefined }, 'https://idp.test', 'OIDC client ID and secret are required'],
    [{ ...OIDC, oidcIssuer: ' ' }, undefined, 'OIDC issuer is required because OIDC_ISSUER is not configured'],
  ])('refuses an incomplete sign-in (%#)', (server, issuer, message) => {
    expect(() => listAgentManagerVariables(server, issuer)).toThrow(message);
  });

  it('leaves out a distance that is no number', () => {
    const lines = listAgentManagerVariables({ ...KEY, autoEnrichVectorMaxCosineDistance: null as never }, undefined);

    expect(lines.join()).not.toContain('COSINE');
  });
});
