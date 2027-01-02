import { spawnSync } from 'node:child_process';

import { decabillBillingStack as stack } from './decabill-billing.stack';

// The package has no types of its own.
const { load } = jest.requireActual<{ load(text: string): unknown }>('js-yaml');

describe('decabillBillingStack', () => {
  const userData = (): string =>
    Buffer.from(
      stack.buildUserData?.({
        hostname: 'host',
        baseDomain: 'example.com',
        effectiveConfig: { authenticationMethod: 'users' },
      }) ?? '',
      'base64',
    ).toString('utf-8');

  it('declares label, description, product fields, compatibility and provisioning hooks', () => {
    expect(stack.key).toBe('decabill-billing');
    expect(stack.displayName).toBeTruthy();
    expect(stack.description).toBeTruthy();
    expect(stack.productConfigFields?.length).toBeGreaterThan(0);
    expect(stack.compatibleOsImages?.length).toBeGreaterThan(0);
    expect(stack.authenticationMethods).toEqual(['users', 'api-key', 'oidc', 'saml']);
    expect(stack.buildUpdateCommand?.()).toContain('docker compose up -d --pull=always');
    expect(typeof stack.assertOrderConfig).toBe('function');
  });

  it('requests certificates with the contact of the operator', () => {
    const context = {
      hostname: 'host',
      baseDomain: 'example.com',
      effectiveConfig: {},
      letsEncryptEmail: 'ops@example.com',
    };
    const script = Buffer.from(stack.buildUserData?.(context) ?? '', 'base64').toString('utf-8');

    expect(script).toContain('--email "ops@example.com"');
    expect(userData()).not.toContain('--email "');
  });

  it('keeps what older plans rely on', () => {
    expect(stack.legacyKeys).toBeUndefined();
    expect(stack.legacyDefault).toBeUndefined();
    expect(stack.capabilities?.consoleLink).toBe(true);
  });

  it('offers only its own product fields', () => {
    expect(stack.productConfigFields).toContain('saml');
    expect(stack.productConfigFields).not.toContain('git');
  });

  it('builds valid bash', () => {
    const result = spawnSync('bash', ['-n'], { input: userData(), encoding: 'utf-8' });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('gives worker and scheduler a process healthcheck and keeps the image check for the API', () => {
    const compose = /cat > \S+\/docker-compose\.yaml <<'([A-Za-z0-9_]+)'\n([\s\S]*?)\n\1\n/.exec(userData())?.[2] ?? '';
    const { services } = load(compose) as {
      services: Record<string, { container_name: string; healthcheck?: { test: string[] } }>;
    };
    const byName = (name: string): { healthcheck?: { test: string[] } } | undefined =>
      Object.values(services).find((service) => service.container_name === `decabill-billing-${name}`);

    expect(byName('worker')?.healthcheck?.test).toEqual(['CMD-SHELL', 'kill -0 1']);
    expect(byName('scheduler')?.healthcheck?.test).toEqual(['CMD-SHELL', 'kill -0 1']);
    expect(byName('api')).toBeDefined();
    expect(byName('api')?.healthcheck).toBeUndefined();
  });
});
