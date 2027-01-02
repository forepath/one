import { generateKeyPairSync } from 'node:crypto';

import type { DeploymentProviderConnection } from '@forepath/agenstra/backend/util-contributor-host';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });

export const GITHUB_TEST_PRIVATE_KEY = keys.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
export const GITHUB_TEST_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' });
export const GITHUB_TEST_RUN = {
  id: 99,
  name: 'Deploy',
  display_title: 'Deploy prod',
  status: 'completed',
  conclusion: 'success',
  head_branch: 'main',
  head_sha: 'abc',
  html_url: 'https://github.com/o/r/actions/runs/99',
  created_at: new Date(Date.now()).toISOString(),
  updated_at: new Date(Date.now() + 60_000).toISOString(),
  run_started_at: new Date(Date.now()).toISOString(),
};

export function tokenConnection(overrides: Partial<DeploymentProviderConnection> = {}): DeploymentProviderConnection {
  return {
    id: 'conn-1',
    provider: 'github',
    baseUrl: null,
    authType: 'token',
    appId: null,
    installationId: null,
    username: null,
    secrets: { token: 'ghp_secrettokenvalue123' },
    ...overrides,
  };
}

export function appConnection(): DeploymentProviderConnection {
  return tokenConnection({
    authType: 'app',
    appId: '123',
    installationId: '456',
    secrets: { privateKey: GITHUB_TEST_PRIVATE_KEY },
  });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
