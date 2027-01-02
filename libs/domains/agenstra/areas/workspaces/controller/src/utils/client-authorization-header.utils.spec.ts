import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';

import { createClientAuthorizationHeader } from './client-authorization-header.utils';
import { createClientMtlsAuthorizationHeader } from './client-mtls-authorization.utils';

jest.mock('./client-mtls-authorization.utils', () => ({
  createClientMtlsAuthorizationHeader: jest.fn(() => 'Mtls x'),
}));

describe('createClientAuthorizationHeader', () => {
  const getAccessToken = jest.fn(async () => 'token');
  const header = (client: Partial<ClientEntity>) =>
    createClientAuthorizationHeader(client as ClientEntity, getAccessToken);

  it('supports every kind of sign-in', async () => {
    await expect(header({ authenticationType: AuthenticationType.API_KEY, apiKey: 'key' })).resolves.toBe('Bearer key');
    await expect(header({ authenticationType: AuthenticationType.OIDC })).resolves.toBe('Bearer token');
    await expect(header({ authenticationType: AuthenticationType.MTLS })).resolves.toBe('Mtls x');
    expect(createClientMtlsAuthorizationHeader).toHaveBeenCalledTimes(1);
  });

  it('refuses a workspace without a usable sign-in', async () => {
    await expect(header({ authenticationType: AuthenticationType.API_KEY })).rejects.toThrow('API key');
    await expect(header({ authenticationType: 'other' as AuthenticationType })).rejects.toThrow('Unsupported');
  });
});
