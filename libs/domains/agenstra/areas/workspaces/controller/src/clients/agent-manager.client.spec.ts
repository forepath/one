import type { ClientEntity, OidcClientCredentialsService } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import axios from 'axios';

import type { ClientsRepository } from '../repositories/clients.repository';
import { createWorkspace } from '../testing/agent-manager.testing';
import { validateClientEndpointWithDnsOrThrow } from '../utils/client-endpoint-security.utils';

import { AgentManagerClient } from './agent-manager.client';

jest.mock('axios');
jest.mock('../utils/client-endpoint-security.utils', () => ({
  ...jest.requireActual('../utils/client-endpoint-security.utils'),
  validateClientEndpointWithDnsOrThrow: jest.fn(),
}));

describe('AgentManagerClient', () => {
  const request = jest.mocked(axios.request);
  const logger = new Logger('caller');
  const call = { method: 'GET', path: '/agents' } as const;
  let workspace: ClientEntity;
  let client: AgentManagerClient;
  const answer = (status: number, data: unknown = {}) => request.mockResolvedValue({ status, data, headers: {} });
  const fail = (parts: object) => request.mockRejectedValue(Object.assign(new Error('failed'), parts));

  beforeEach(() => {
    jest.resetAllMocks();
    workspace = createWorkspace();
    client = new AgentManagerClient(
      { getById: async () => workspace } as unknown as ClientsRepository,
      { getAccessToken: async () => 'token' } as unknown as OidcClientCredentialsService,
    );

    for (const level of ['debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
  });

  it('checks the address before it sends anything', async () => {
    jest.mocked(validateClientEndpointWithDnsOrThrow).mockRejectedValue(new BadRequestException('private address'));

    await expect(client.request('c1', call, { logger })).rejects.toThrow('private address');
    expect(request).not.toHaveBeenCalled();
  });

  it('signs in and hands the body of the answer over', async () => {
    answer(200, [1]);

    await expect(client.request('c1', call, { logger })).resolves.toEqual([1]);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://manager.test/api/agents',
        headers: expect.objectContaining({ Authorization: 'Bearer key' }),
      }),
    );
    expect(request.mock.calls[0][0]).not.toHaveProperty('timeout');
  });

  it('sends no sign-in over an anonymous connection', async () => {
    answer(503);

    const connection = await client.connect('c1', { anonymous: true });

    await client.send(connection, { ...call, anyStatus: true, timeout: 5 });

    const [config] = request.mock.calls[0];

    expect(config).not.toHaveProperty('headers');
    expect(config.timeout).toBe(5);
    expect(config.validateStatus?.(503)).toBe(true);
  });

  it('uses one connection for several calls', async () => {
    answer(200);

    const connection = await client.connect('c1');

    await client.request(connection, call, { logger });
    await client.request(connection, call, { logger });

    expect(validateClientEndpointWithDnsOrThrow).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('turns refused calls into errors for the user', async () => {
    answer(404, { message: 'gone' });
    await expect(client.request('c1', call, { logger })).rejects.toEqual(new NotFoundException('gone'));

    answer(422);
    await expect(client.request('c1', call, { logger })).rejects.toEqual(
      new BadRequestException('Request failed: Request failed'),
    );
  });

  it('follows the options for refused calls', async () => {
    answer(409, { message: 'taken' });
    await expect(client.request('c1', call, { logger })).rejects.toThrow(BadRequestException);
    await expect(client.request('c1', call, { logger, passConflict: true })).rejects.toThrow(ConflictException);

    answer(404);
    await expect(client.request('c1', call, { logger, missingAsNull: true })).resolves.toBeNull();

    answer(400, { code: 'E' });
    await expect(
      client.request('c1', call, { logger, describeBadRequest: () => ({ code: 'E' }) }),
    ).rejects.toMatchObject({ response: { code: 'E' } });

    answer(416);
    await expect(client.requestResponse('c1', call, { logger, acceptedStatuses: [416] })).resolves.toMatchObject({
      status: 416,
    });
  });

  it('writes no line for a refused call if the caller wants none', async () => {
    answer(404);
    await expect(client.request('c1', call, { logger, refusalSubject: null })).rejects.toThrow();
    expect(Logger.prototype.error).not.toHaveBeenCalled();

    await expect(client.request('c1', call, { logger })).rejects.toThrow();
    expect(Logger.prototype.error).toHaveBeenCalledTimes(1);
  });

  it('explains calls without an answer', async () => {
    fail({ request: {} });
    await expect(client.request('c1', call, { logger })).rejects.toThrow(
      'Failed to connect to client endpoint: failed',
    );

    fail({});
    await expect(client.request('c1', call, { logger })).rejects.toThrow('Request setup failed: failed');

    fail({ request: {}, code: 'ECONNABORTED' });
    await expect(client.request('c1', call, { logger })).rejects.toThrow('Failed to connect');
    await expect(client.request('c1', call, { logger, explainTimeout: true })).rejects.toThrow('timed out');
  });

  it('leaves failed calls to the caller, but not refused ones', async () => {
    const onFailure = jest.fn().mockReturnValue('instead');

    fail({ request: {} });
    await expect(client.request('c1', call, { logger, onFailure })).resolves.toBe('instead');
    expect(onFailure).toHaveBeenCalledWith(expect.any(Error), 'https://manager.test/api/agents');

    answer(400, { message: 'wrong' });
    await expect(client.request('c1', call, { logger, onFailure })).rejects.toThrow('wrong');
    expect(onFailure).toHaveBeenCalledTimes(1);
  });
});
