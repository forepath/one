import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';

import { isTrustedOidcIssuer, requestClientAccessToken, resolveOidcIssuer } from './client-access-token.utils';

describe('access token for an agent manager', () => {
  const before = { ...process.env };
  const credentials = { getAccessToken: jest.fn(async () => 'token') };
  const client = {
    authenticationType: AuthenticationType.OIDC,
    oidcClientId: 'id',
    oidcClientSecret: 'secret',
  } as ClientEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OIDC_ISSUER = 'https://sign-in.example.com/';
    process.env.OIDC_TRUSTED_CLIENT_ISSUERS = 'http://keycloak:8080/realms/x';
  });

  afterAll(() => {
    process.env = before;
  });

  it('uses the issuer of the workspace, otherwise the one of the installation', () => {
    expect(resolveOidcIssuer({ oidcIssuer: ' https://own ' })).toBe('https://own');
    expect(resolveOidcIssuer({})).toBe('https://sign-in.example.com/');
  });

  it('only trusts issuers that the operator has set', async () => {
    expect(isTrustedOidcIssuer('https://sign-in.example.com')).toBe(true);
    expect(isTrustedOidcIssuer('http://keycloak:8080/realms/x/')).toBe(true);
    expect(isTrustedOidcIssuer('http://other')).toBe(false);

    await requestClientAccessToken(client, credentials);
    await requestClientAccessToken({ ...client, oidcIssuer: 'http://other' } as ClientEntity, credentials);
    const [[trusted], [foreign]] = credentials.getAccessToken.mock.calls as unknown as object[][];

    expect(trusted).toMatchObject({ clientId: 'id', assertUrlAllowed: undefined, lookup: undefined });
    expect(foreign).toMatchObject({ assertUrlAllowed: expect.any(Function), lookup: expect.any(Function) });
  });

  it('refuses a workspace without OIDC or without its credentials', async () => {
    const apiKey = { ...client, authenticationType: AuthenticationType.API_KEY } as ClientEntity;
    const incomplete = { ...client, oidcClientSecret: undefined } as ClientEntity;

    await expect(requestClientAccessToken(apiKey, credentials)).rejects.toThrow('not configured for OIDC');
    await expect(requestClientAccessToken(incomplete, credentials)).rejects.toThrow('credentials');
    delete process.env.OIDC_ISSUER;
    await expect(requestClientAccessToken(client, credentials)).rejects.toThrow('issuer');
  });
});
