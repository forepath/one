import { AuthenticationType } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import axios from 'axios';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security';

import { AgentManagerRequestsService } from './agent-manager-requests.service';

jest.mock('axios');
jest.mock('../utils/client-endpoint-security', () => ({
  ...jest.requireActual('../utils/client-endpoint-security'),
  validateClientEndpointWithDnsOrThrow: jest.fn().mockResolvedValue(undefined),
}));

describe('AgentManagerRequestsService', () => {
  const send = axios.request as jest.Mock;
  const client = {
    id: 'c',
    endpoint: 'http://agent-manager:3000/',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'key' as string | undefined,
  };
  const clients = { findByIdOrThrow: jest.fn(async () => client) };
  const oidcClientCredentials = { getAccessToken: jest.fn(async () => 'token') };
  const service = new AgentManagerRequestsService(
    new AgentManagerClient(clients as never, oidcClientCredentials as never),
  );
  const request = { method: 'GET', path: 'acme/config', label: 'Acme config proxy' } as const;

  beforeEach(() => {
    send.mockReset().mockResolvedValue({ status: 200, data: { ok: true } });
  });

  it('asks the agent manager of the workspace with its key, after it has checked the address', async () => {
    await expect(
      service.requestForAgent('c', 'a', { ...request, method: 'POST', data: { code: 'x' } }),
    ).resolves.toEqual({ ok: true });

    expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledWith(client.endpoint);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: 'http://agent-manager:3000/api/agents/a/acme/config',
        data: { code: 'x' },
        headers: expect.objectContaining({ Authorization: 'Bearer key' }),
      }),
    );
  });

  it('checks the certificate of a secure address', async () => {
    clients.findByIdOrThrow.mockResolvedValueOnce({ ...client, endpoint: 'https://manager.example' });
    await service.requestForAgent('c', 'a', request);

    expect(send.mock.calls[0][0].httpsAgent.options.rejectUnauthorized).toBe(true);
  });

  it('signs in with a token', async () => {
    clients.findByIdOrThrow.mockResolvedValueOnce({
      ...client,
      authenticationType: AuthenticationType.OIDC,
      oidcIssuer: 'https://auth.example.com',
      oidcClientId: 'id',
      oidcClientSecret: 'secret',
    } as never);
    await service.requestForAgent('c', 'a', request);

    expect(oidcClientCredentials.getAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'id' }));
    expect(send.mock.calls[0][0].headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token' }));
  });

  it('does not ask without a key', async () => {
    clients.findByIdOrThrow.mockResolvedValueOnce({ ...client, apiKey: undefined });

    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow('API key is not configured');
    expect(send).not.toHaveBeenCalled();
  });

  it('passes a busy agent manager through with its message', async () => {
    const message = 'The environment configuration is being applied. Try again in a moment.';

    send.mockResolvedValue({ status: 409, data: { message } });

    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow(new ConflictException(message));
  });

  it('tells a missing environment from other errors', async () => {
    send.mockResolvedValueOnce({ status: 404, data: { message: 'Agent not found' } });
    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow(new NotFoundException('Agent not found'));

    send.mockResolvedValueOnce({ status: 400, data: {} });
    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow(new BadRequestException('Request failed'));
  });

  it('reports an agent manager that cannot be reached', async () => {
    send.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow(
      new BadRequestException('connect ECONNREFUSED'),
    );

    send.mockRejectedValueOnce(new Error(''));
    await expect(service.requestForAgent('c', 'a', request)).rejects.toThrow('Acme config proxy request failed');
  });
});
