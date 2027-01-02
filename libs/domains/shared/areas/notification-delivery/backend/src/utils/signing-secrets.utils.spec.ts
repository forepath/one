import { resolveActiveSigningSecrets } from './signing-secrets.utils';

describe('resolveActiveSigningSecrets', () => {
  it('returns only the current secret without an active overlap', () => {
    const expired = {
      signingSecret: 'a',
      previousSigningSecret: 'b',
      previousSigningSecretExpiresAt: new Date(1_000),
    };

    expect(resolveActiveSigningSecrets({ signingSecret: 'a', previousSigningSecret: null })).toEqual(['a']);
    expect(resolveActiveSigningSecrets(expired, 2_000)).toEqual(['a']);
  });

  it('adds the previous secret while the overlap is active', () => {
    const active = {
      signingSecret: 'a',
      previousSigningSecret: 'b',
      previousSigningSecretExpiresAt: new Date(3_000),
    };

    expect(resolveActiveSigningSecrets(active, 2_000)).toEqual(['a', 'b']);
  });
});
