import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';

import { AuthenticationType } from '@forepath/identity/backend';

import { API_KEY_CLIENT, OIDC_CLIENT } from '../testing/workspace-services.testing';

import { AgentManagerSocketsService } from './agent-manager-sockets.service';

describe('AgentManagerSocketsService', () => {
  const clients = { getById: jest.fn() };
  const tokens = { getAccessToken: jest.fn(async () => 'token') };
  const sockets = new AgentManagerSocketsService(clients as never, tokens as never);
  const logger = { debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const before = process.env.CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED;

  afterEach(() => {
    if (before === undefined) delete process.env.CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED;
    else process.env.CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED = before;
  });

  it('signs in with the key or with a new token', async () => {
    clients.getById.mockResolvedValueOnce(API_KEY_CLIENT);
    await expect(sockets.getAuthorization('test-uuid')).resolves.toBe('Bearer test-api-key-123');

    clients.getById.mockResolvedValueOnce({ ...OIDC_CLIENT, oidcIssuer: 'https://idp.test' });
    await expect(sockets.getAuthorization('oidc-client-uuid')).resolves.toBe('Bearer token');
  });

  it.each([
    [{ ...API_KEY_CLIENT, apiKey: undefined }, 'API key not configured for client'],
    [{ ...API_KEY_CLIENT, authenticationType: AuthenticationType.MTLS }, 'Client certificate is not configured'],
    [{ ...API_KEY_CLIENT, authenticationType: 'other' }, 'Unsupported authentication type'],
  ])('says what is missing (%#)', async (client, message) => {
    clients.getById.mockResolvedValueOnce(client);

    await expect(sockets.getAuthorization('test-uuid')).rejects.toThrow(message);
  });

  it('refuses addresses in the private network', async () => {
    await expect(sockets.assertAddress('http://127.0.0.1:3000')).rejects.toThrow('private or loopback');
    await expect(sockets.assertAddress('https://manager.test')).resolves.toBeUndefined();
  });

  it('checks certificates and the address of every connection', () => {
    const secured = sockets.secure('https://manager.test/agents', logger);

    expect(secured.rejectUnauthorized).toBe(true);
    expect(secured.agent).toBeInstanceOf(HttpsAgent);
    expect((secured.agent as HttpsAgent).options).toMatchObject({
      rejectUnauthorized: true,
      lookup: expect.any(Function),
    });
    expect(sockets.secure('http://manager.test', logger).agent).toBeInstanceOf(HttpAgent);

    process.env.CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED = 'false';
    expect(sockets.secure('https://manager.test', logger).rejectUnauthorized).toBe(false);
  });
});
