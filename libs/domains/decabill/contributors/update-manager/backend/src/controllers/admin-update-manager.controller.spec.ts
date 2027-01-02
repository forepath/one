import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import type { UpdateManagerService } from '../services/update-manager.service';

import { AdminUpdateManagerController } from './admin-update-manager.controller';

const ADMIN = { user: { id: 'admin-1', roles: [UserRole.ADMIN] } } as unknown as RequestWithUser;
const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const OPTIONS = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminUpdateManagerController', () => {
  const answer = {};
  const updateManager = {
    getOverview: jest.fn().mockResolvedValue(answer),
    getHistory: jest.fn().mockResolvedValue(answer),
    listRuns: jest.fn().mockResolvedValue(answer),
    getRun: jest.fn().mockResolvedValue(answer),
    installTooling: jest.fn().mockResolvedValue(answer),
    upgrade: jest.fn().mockResolvedValue(answer),
  };
  const controller = new AdminUpdateManagerController(updateManager as unknown as UpdateManagerService);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
    const body = {} as never;
    const request = ADMIN;

    await expect(controller.getOverview('sub', 'item', request)).resolves.toBe(answer);
    await controller.getHistory('sub', 'item', request);
    await controller.listRuns('sub', 'item', request);
    await controller.getRun('sub', 'item', 'run', request);
    await controller.installTooling('sub', 'item', request);
    await controller.upgrade('sub', 'item', body, request);

    expect(updateManager.getOverview).toHaveBeenCalledWith('sub', 'item', OPTIONS);
    expect(updateManager.getHistory).toHaveBeenCalledWith('sub', 'item', OPTIONS);
    expect(updateManager.listRuns).toHaveBeenCalledWith('sub', 'item', OPTIONS);
    expect(updateManager.getRun).toHaveBeenCalledWith('sub', 'item', 'run', OPTIONS);
    expect(updateManager.installTooling).toHaveBeenCalledWith('sub', 'item', OPTIONS);
    expect(updateManager.upgrade).toHaveBeenCalledWith('sub', 'item', body, OPTIONS);
  });

  it('refuses customers and requests without a user', async () => {
    await expect(controller.getOverview('sub', 'item', CUSTOMER)).rejects.toThrow(ForbiddenException);
    await expect(controller.installTooling('sub', 'item')).rejects.toThrow();
    expect(updateManager.getOverview).not.toHaveBeenCalled();
    expect(updateManager.installTooling).not.toHaveBeenCalled();
  });
});
