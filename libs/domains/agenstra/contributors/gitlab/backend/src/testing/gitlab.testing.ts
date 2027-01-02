import type { DeploymentProviderConnection } from '@forepath/agenstra/backend/util-contributor-host';

export const GITLAB_TEST_PIPELINE = {
  id: 77,
  iid: 7,
  status: 'running',
  ref: 'main',
  sha: 'abc',
  web_url: 'https://gitlab.com/g/p/-/pipelines/77',
  started_at: '2026-01-01T00:00:00Z',
  finished_at: null,
};

export const conn = (overrides: Partial<DeploymentProviderConnection> = {}): DeploymentProviderConnection => ({
  id: 'c1',
  provider: 'gitlab',
  baseUrl: null,
  authType: 'token',
  appId: null,
  installationId: null,
  username: null,
  secrets: { token: 'glpat-secretsecretsecret' },
  ...overrides,
});

export const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
