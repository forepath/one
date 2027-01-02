import { BadRequestException } from '@nestjs/common';

import {
  assertNoCredentialKeysInConfig,
  assertWritableOverlay,
  assertWritableSecrets,
  rejectInvalidConfig,
} from './opencode-config-validation.utils';

describe('assertNoCredentialKeysInConfig', () => {
  it('allows non-credential config keys', () => {
    expect(() =>
      assertNoCredentialKeysInConfig({
        model: 'gpt-4',
        provider: { id: 'openai' },
      }),
    ).not.toThrow();
  });

  it('rejects credential-like top-level keys', () => {
    expect(() => assertNoCredentialKeysInConfig({ openai_api_key: 'sk-test' })).toThrow(BadRequestException);
  });

  it('rejects nested credential-like keys', () => {
    expect(() =>
      assertNoCredentialKeysInConfig({
        provider: { access_token: 'secret' },
      }),
    ).toThrow(/Credential-like key 'provider.access_token'/);
  });

  it('rejects credential-like keys inside arrays', () => {
    expect(() =>
      assertNoCredentialKeysInConfig({
        providers: [{ api_key: 'sk-test' }],
      }),
    ).toThrow(/Credential-like key 'providers\[0\]\.api_key'/);
  });

  it('allows null/undefined config', () => {
    expect(() => assertNoCredentialKeysInConfig(undefined)).not.toThrow();
    expect(() => assertNoCredentialKeysInConfig(null)).not.toThrow();
  });
});

describe('checks before saving', () => {
  it('refuses credentials and values that a higher layer has locked', () => {
    expect(() => assertWritableOverlay({ model: 'a/b' }, [], [])).not.toThrow();
    expect(() => assertWritableOverlay(null, ['/model'], [])).not.toThrow();
    expect(() => assertWritableOverlay({ openai_api_key: 'sk-test' }, [], [])).toThrow(BadRequestException);
    expect(() => assertWritableOverlay({ model: 'a/b' }, ['/model'], [])).toThrow(BadRequestException);
  });

  it('accepts requests without secrets', () => {
    expect(() => assertWritableSecrets(undefined, ['/providers'])).not.toThrow();
    expect(() => assertWritableSecrets(null, ['/providers'])).not.toThrow();
  });

  it('passes other errors on', () => {
    const failure = new Error('database is gone');

    expect(() =>
      rejectInvalidConfig(() => {
        throw failure;
      }),
    ).toThrow(failure);
  });
});
