import { spawnSync } from 'node:child_process';

import { agenstraManagerStack as stack } from './agenstra-manager.stack';

describe('agenstraManagerStack', () => {
  const userData = (): string =>
    Buffer.from(
      stack.buildUserData?.({
        hostname: 'host',
        baseDomain: 'example.com',
        effectiveConfig: { authenticationMethod: 'api-key' },
      }) ?? '',
      'base64',
    ).toString('utf-8');

  it('declares label, description, product fields, compatibility and provisioning hooks', () => {
    expect(stack.key).toBe('agenstra-manager');
    expect(stack.displayName).toBeTruthy();
    expect(stack.description).toBeTruthy();
    expect(stack.productConfigFields?.length).toBeGreaterThan(0);
    expect(stack.compatibleOsImages?.length).toBeGreaterThan(0);
    expect(stack.authenticationMethods).toEqual(['api-key', 'oidc']);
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
    expect(stack.legacyKeys).toEqual(['manager']);
    expect(stack.legacyDefault).toBeUndefined();
    expect(stack.capabilities?.consoleLink).toBeUndefined();
  });

  it('offers only its own product fields', () => {
    expect(stack.productConfigFields).toContain('git');
    expect(stack.productConfigFields).not.toContain('saml');
  });

  it('builds valid bash', () => {
    const result = spawnSync('bash', ['-n'], { input: userData(), encoding: 'utf-8' });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('maps the users method to api-key and keeps others', () => {
    const users: Record<string, unknown> = { authenticationMethod: 'users' };
    const oidc: Record<string, unknown> = { authenticationMethod: 'oidc' };

    stack.prepareOrderConfig?.(users);
    stack.prepareOrderConfig?.(oidc);

    expect(users['authenticationMethod']).toBe('api-key');
    expect(oidc['authenticationMethod']).toBe('oidc');
  });
});
