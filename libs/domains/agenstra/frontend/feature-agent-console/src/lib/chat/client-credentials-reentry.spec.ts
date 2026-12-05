import {
  clientCredentialsReentryMissing,
  clientCredentialsReentryRequired,
  type EditingClientOriginal,
} from './client-credentials-reentry';

describe('client credentials re-entry', () => {
  const original: EditingClientOriginal = { endpoint: 'https://manager.example.com', authenticationType: 'api_key' };

  it('is not required when endpoint and authentication type are unchanged', () => {
    const current = { endpoint: 'https://Manager.example.com/', authenticationType: 'api_key' as const };

    expect(clientCredentialsReentryRequired(original, current)).toBe(false);
    expect(clientCredentialsReentryMissing(original, current)).toBe(false);
  });

  it('requires the API key again when the endpoint changes', () => {
    const current = { endpoint: 'https://other.example.com', authenticationType: 'api_key' as const };

    expect(clientCredentialsReentryRequired(original, current)).toBe(true);
    expect(clientCredentialsReentryMissing(original, current)).toBe(true);
    expect(clientCredentialsReentryMissing(original, { ...current, apiKey: 'new-key' })).toBe(false);
  });

  it('requires OIDC client credentials when switching to OIDC or changing the issuer', () => {
    const switched = { endpoint: original.endpoint, authenticationType: 'oidc' as const, oidcClientId: 'id' };

    expect(clientCredentialsReentryMissing(original, switched)).toBe(true);
    expect(clientCredentialsReentryMissing(original, { ...switched, oidcClientSecret: 'secret' })).toBe(false);

    const oidcOriginal: EditingClientOriginal = { ...original, authenticationType: 'oidc' };

    expect(
      clientCredentialsReentryRequired(oidcOriginal, {
        endpoint: original.endpoint,
        authenticationType: 'oidc',
        oidcIssuer: 'https://idp.example.com',
      }),
    ).toBe(true);
  });

  it('requires certificate and key for mTLS', () => {
    const current = {
      endpoint: 'https://other.example.com',
      authenticationType: 'mtls' as const,
      mtlsCertificate: 'c',
    };

    expect(clientCredentialsReentryMissing(original, current)).toBe(true);
    expect(clientCredentialsReentryMissing(original, { ...current, mtlsPrivateKey: 'k' })).toBe(false);
  });

  it('is never required before the modal captured the original workspace', () => {
    expect(clientCredentialsReentryRequired(null, { endpoint: 'https://x.example.com' })).toBe(false);
  });
});
