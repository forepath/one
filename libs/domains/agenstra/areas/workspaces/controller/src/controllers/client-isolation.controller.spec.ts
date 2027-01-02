import { ForbiddenException } from '@nestjs/common';

import { ClientIsolationController } from './client-isolation.controller';

describe('ClientIsolationController', () => {
  const isolation = { getSummary: jest.fn(async () => 'summary'), probe: jest.fn(async () => 'probed') };
  const access = { ensureReadAccess: jest.fn(), ensureManagementAccess: jest.fn() };
  const controller = new ClientIsolationController(isolation as never, access as never);
  const request = {} as never;

  it('shows the isolation to everybody who may read the workspace', async () => {
    await expect(controller.getIsolation('w1', request)).resolves.toBe('summary');
    expect(access.ensureReadAccess).toHaveBeenCalledWith('w1', request);

    access.ensureReadAccess.mockRejectedValueOnce(new ForbiddenException());
    await expect(controller.getIsolation('w1', request)).rejects.toThrow(ForbiddenException);
    expect(isolation.getSummary).toHaveBeenCalledTimes(1);
  });

  it('only checks again for those who may change the workspace', async () => {
    await expect(controller.probeIsolation('w1', request)).resolves.toBe('probed');
    expect(access.ensureManagementAccess).toHaveBeenCalledWith('w1', request);

    access.ensureManagementAccess.mockRejectedValueOnce(new ForbiddenException());
    await expect(controller.probeIsolation('w1', request)).rejects.toThrow(ForbiddenException);
    expect(isolation.probe).toHaveBeenCalledTimes(1);
  });
});
