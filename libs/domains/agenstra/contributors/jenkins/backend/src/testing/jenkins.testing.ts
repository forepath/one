import type { DeploymentProviderConnection } from '@forepath/agenstra/backend/util-contributor-host';

export const conn = (overrides: Partial<DeploymentProviderConnection> = {}): DeploymentProviderConnection => ({
  id: 'c1',
  provider: 'jenkins',
  baseUrl: 'https://ci.example.com',
  authType: 'token',
  appId: null,
  installationId: null,
  username: 'deployer',
  secrets: { token: 'jenkins-api-token-secret' },
  ...overrides,
});

export const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
