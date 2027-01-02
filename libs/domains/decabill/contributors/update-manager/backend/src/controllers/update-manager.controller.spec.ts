import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { PATH_METADATA } from '@nestjs/common/constants';

import type { UpdateManagerService } from '../services/update-manager.service';

import { AdminUpdateManagerController } from './admin-update-manager.controller';
import { UpdateManagerController } from './update-manager.controller';

const CUSTOMER = { user: { id: 'customer-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const OPTIONS = { userId: 'customer-1' };

function routePaths(controller: new (...args: never[]) => unknown): string[] {
  const prototype = controller.prototype as Record<string, unknown>;

  return Object.getOwnPropertyNames(prototype)
    .map((name) => Reflect.getMetadata(PATH_METADATA, prototype[name] as object) as string | undefined)
    .filter((path): path is string => typeof path === 'string');
}

describe('UpdateManagerController', () => {
  const answer = {};
  const updateManager = {
    getOverview: jest.fn().mockResolvedValue(answer),
    getHistory: jest.fn().mockResolvedValue(answer),
    listRuns: jest.fn().mockResolvedValue(answer),
    getRun: jest.fn().mockResolvedValue(answer),
    installTooling: jest.fn().mockResolvedValue(answer),
    upgrade: jest.fn().mockResolvedValue(answer),
  };
  const controller = new UpdateManagerController(updateManager as unknown as UpdateManagerService);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the signed-in customer', async () => {
    const body = {} as never;
    const request = CUSTOMER;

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

  it('refuses requests without a user', async () => {
    await expect(controller.getOverview('sub', 'item')).rejects.toThrow('User not authenticated');
    await expect(controller.installTooling('sub', 'item')).rejects.toThrow();
    expect(updateManager.getOverview).not.toHaveBeenCalled();
    expect(updateManager.installTooling).not.toHaveBeenCalled();
  });

  it.each([UpdateManagerController, AdminUpdateManagerController])(
    '%p installs the tooling but never removes it while the add-on is active',
    (type) => {
      const paths = routePaths(type as never);

      expect(paths).toContain('tooling/install');
      expect(paths).not.toContain('tooling/uninstall');
      expect(paths).toContain('reboot');
    },
  );
});
