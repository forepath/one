import { AuthenticationType } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { ClientsController } from './clients.controller';

describe('ClientsController', () => {
  const list = { list: jest.fn(), get: jest.fn() };
  const changes = { create: jest.fn(), update: jest.fn(), removeWithServer: jest.fn() };
  const caller = { userId: 'u1', isApiKeyAuth: false };
  const access = { getCaller: jest.fn(), ensureReadAccess: jest.fn(), ensureManagementAccess: jest.fn() };
  const host = { ping: jest.fn() };
  const controller = new ClientsController(list as never, changes as never, access as never, host as never);
  const request = { user: { id: 'u1' } } as never;
  const answer = { id: 'w1' };

  beforeEach(() => {
    jest.resetAllMocks();
    access.getCaller.mockReturnValue(caller);
  });

  it.each([
    [undefined, undefined, { limit: 10, offset: 0 }],
    [20, 5, { limit: 20, offset: 5 }],
    [5000, 0, { limit: 500, offset: 0 }],
  ])('lists workspaces in pages that have a limit (%s, %s)', async (limit, offset, page) => {
    list.list.mockResolvedValue([answer]);

    await expect(controller.getClients(limit, offset, 'x', request)).resolves.toEqual([answer]);
    expect(list.list).toHaveBeenCalledWith({ ...page, search: 'x' }, caller);
  });

  it('reads, creates and changes a workspace for the caller', async () => {
    const dto = { name: 'New', endpoint: 'https://a.test', authenticationType: AuthenticationType.API_KEY };

    list.get.mockResolvedValue(answer);
    changes.create.mockResolvedValue({ ...answer, apiKey: 'key' });
    changes.update.mockResolvedValue(answer);

    await expect(controller.getClient('w1', request)).resolves.toBe(answer);
    await expect(controller.createClient(dto, request)).resolves.toEqual({ ...answer, apiKey: 'key' });
    await expect(controller.updateClient('w1', { name: 'Other' }, request)).resolves.toBe(answer);

    expect(list.get).toHaveBeenCalledWith('w1', caller);
    expect(changes.create).toHaveBeenCalledWith(dto, caller);
    expect(changes.update).toHaveBeenCalledWith('w1', { name: 'Other' }, caller);
  });

  it('asks the agent manager only for those who may read the workspace', async () => {
    host.ping.mockResolvedValue({ reachable: true });
    await expect(controller.pingClient('w1', request)).resolves.toEqual({ reachable: true });
    expect(access.ensureReadAccess).toHaveBeenCalledWith('w1', request);

    host.ping.mockClear();
    access.ensureReadAccess.mockRejectedValue(new ForbiddenException());
    await expect(controller.pingClient('w1', request)).rejects.toThrow(ForbiddenException);
    expect(host.ping).not.toHaveBeenCalled();
  });

  it('checks the access before the server of a workspace is deleted', async () => {
    await controller.deleteClient('w1', request);
    expect(changes.removeWithServer).toHaveBeenCalledWith('w1', caller);

    changes.removeWithServer.mockClear();
    access.ensureManagementAccess.mockRejectedValue(new ForbiddenException());
    await expect(controller.deleteClient('w1', request)).rejects.toThrow(ForbiddenException);
    expect(changes.removeWithServer).not.toHaveBeenCalled();
  });
});
