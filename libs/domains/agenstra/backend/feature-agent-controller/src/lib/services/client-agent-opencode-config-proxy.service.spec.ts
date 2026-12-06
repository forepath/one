import { AuthenticationType } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import axios from 'axios';

import { ClientAgentOpencodeConfigProxyService } from './client-agent-opencode-config-proxy.service';

jest.mock('axios');
jest.mock('../utils/client-endpoint-security', () => ({
  ...jest.requireActual('../utils/client-endpoint-security'),
  validateClientEndpointWithDnsOrThrow: jest.fn().mockResolvedValue(undefined),
}));

describe('ClientAgentOpencodeConfigProxyService error mapping', () => {
  const request = axios.request as jest.Mock;
  const service = new ClientAgentOpencodeConfigProxyService(
    {} as never,
    {
      findByIdOrThrow: jest.fn().mockResolvedValue({
        endpoint: 'http://agent-manager:3000',
        authenticationType: AuthenticationType.API_KEY,
        apiKey: 'key',
      }),
    } as never,
  );

  afterEach(() => request.mockReset());

  it('passes a busy agent-manager (409) through as 409 with its message', async () => {
    request.mockResolvedValue({
      status: 409,
      data: { message: 'The environment configuration is being applied. Try again in a moment.' },
    });

    await expect(service.startMcpAuth('c', 'a', 'linear', 'https://cb')).rejects.toThrow(
      new ConflictException('The environment configuration is being applied. Try again in a moment.'),
    );
  });

  it('keeps 404 and other client errors as before', async () => {
    request.mockResolvedValueOnce({ status: 404, data: { message: 'Agent not found' } });
    await expect(service.completeMcpAuth('c', 'a', 'linear', 'code')).rejects.toBeInstanceOf(NotFoundException);

    request.mockResolvedValueOnce({ status: 400, data: { message: 'bad' } });
    await expect(service.completeMcpAuth('c', 'a', 'linear', 'code')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('passes the manager-reported unavailable models through, dropping malformed entries', async () => {
    request.mockResolvedValueOnce({
      status: 201,
      data: { ok: true, unavailableModels: ['opencode/glm-5-free', 42, ' '] },
    });
    await expect(service.syncEffective('c', 'a', {})).resolves.toEqual({
      ok: true,
      unavailableModels: ['opencode/glm-5-free'],
    });

    request.mockResolvedValueOnce({ status: 201, data: { ok: true } });
    await expect(service.syncEffective('c', 'a', {})).resolves.toEqual({ ok: true, unavailableModels: undefined });
  });
});
