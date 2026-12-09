import { CART_SECRET_PLACEHOLDER } from '../constants/cart.constants';

import {
  containsCartSecretPlaceholder,
  maskCartAddonConfigs,
  maskCartRequestedConfig,
  restoreCartAddonConfigs,
  restoreCartRequestedConfig,
} from './cart-config-secrets.util';

describe('cart config secrets', () => {
  const stored = {
    service: 'agenstra-controller',
    provider: 'hetzner',
    location: 'fsn1',
    staticApiKey: 'key-1',
    hetznerApiToken: 'tok',
    smtp: { host: 'mail', port: 587, user: 'u', password: 'pw' },
    oidc: { issuer: 'https://idp', clientId: 'c', clientSecret: 's' },
    env: { FOO: 'bar' },
    git: { privateKey: '-----BEGIN', username: 'me' },
  };

  it('masks secret values and keeps the rest', () => {
    const masked = maskCartRequestedConfig(stored);

    expect(masked).toEqual({
      service: 'agenstra-controller',
      provider: 'hetzner',
      location: 'fsn1',
      staticApiKey: CART_SECRET_PLACEHOLDER,
      hetznerApiToken: CART_SECRET_PLACEHOLDER,
      smtp: { host: 'mail', port: 587, user: 'u', password: CART_SECRET_PLACEHOLDER },
      oidc: { issuer: 'https://idp', clientId: 'c', clientSecret: CART_SECRET_PLACEHOLDER },
      env: { FOO: CART_SECRET_PLACEHOLDER },
      git: { privateKey: CART_SECRET_PLACEHOLDER, username: 'me' },
    });
    expect(JSON.stringify(masked)).not.toContain('pw');
  });

  it('keeps empty secret values empty (nothing to hide)', () => {
    expect(maskCartRequestedConfig({ smtp: { password: '' } })).toEqual({ smtp: { password: '' } });
  });

  it('masks every add-on configuration value', () => {
    expect(maskCartAddonConfigs({ a: { user: 'x', empty: '' } })).toEqual({
      a: { user: CART_SECRET_PLACEHOLDER, empty: '' },
    });
  });

  it('restores placeholders from the stored configuration (same path)', () => {
    const incoming = { ...maskCartRequestedConfig(stored), location: 'nbg1' };

    expect(restoreCartRequestedConfig(incoming, stored)).toEqual({ ...stored, location: 'nbg1' });
  });

  it('drops a placeholder without a stored value (never stored, never ordered)', () => {
    const restored = restoreCartRequestedConfig({ staticApiKey: CART_SECRET_PLACEHOLDER, other: 'x' }, {});

    expect(restored).toEqual({ other: 'x' });
    expect(containsCartSecretPlaceholder(restored)).toBe(false);
  });

  it('cannot read a stored secret into another key', () => {
    // The placeholder only restores the value at its own path.
    expect(restoreCartRequestedConfig({ location: CART_SECRET_PLACEHOLDER }, stored)).toEqual({ location: 'fsn1' });
    expect(restoreCartRequestedConfig({ smtp: { host: CART_SECRET_PLACEHOLDER } }, { staticApiKey: 'k' })).toEqual({
      smtp: {},
    });
  });

  it('restores add-on configurations', () => {
    expect(
      restoreCartAddonConfigs({ a: { user: CART_SECRET_PLACEHOLDER, pass: 'new' } }, { a: { user: 'x', pass: 'old' } }),
    ).toEqual({ a: { user: 'x', pass: 'new' } });
  });

  it('never lets client keys reach an object prototype', () => {
    // A JSON body can carry "__proto__" as an own key (JSON.parse defines it instead of setting the prototype).
    const incoming = JSON.parse(
      `{"region":"fsn1","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"nested":{"__proto__":{"x":1},"keep":"y"}}`,
    );
    const restored = restoreCartRequestedConfig(incoming, { region: 'nbg1' }) as Record<string, unknown>;

    expect(restored).toEqual({ region: 'fsn1', nested: { keep: 'y' } });
    expect(Object.getPrototypeOf(restored)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    // Stored values are own properties only: a placeholder under an inherited name restores nothing.
    expect(restoreCartRequestedConfig({ toString: CART_SECRET_PLACEHOLDER }, {})).toEqual({});
  });

  it('detects remaining placeholders', () => {
    expect(containsCartSecretPlaceholder({ a: [{ b: CART_SECRET_PLACEHOLDER }] })).toBe(true);
    expect(containsCartSecretPlaceholder({ a: 'b' })).toBe(false);
  });
});
