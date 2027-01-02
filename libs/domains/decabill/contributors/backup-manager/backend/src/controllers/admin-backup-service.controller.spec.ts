import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/backup-controllers.testing';

import { AdminBackupServiceController } from './admin-backup-service.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminBackupServiceController', () => {
  const dto = { subscriptionItemId: 'item-1' };
  const plans = serviceMock(['overview', 'contentOptions', 'retrySetup', 'create', 'update', 'remove', 'runNow']);
  const controller = new AdminBackupServiceController(plans as never);

  it('has these routes', () => {
    expect(routesOf(AdminBackupServiceController).map(({ route }) => route)).toEqual([
      'GET /',
      'GET content-options',
      'POST setup',
      'POST plans',
      'PUT plans/:planId',
      'DELETE plans/:planId',
      'POST plans/:planId/run',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminBackupServiceController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminBackupServiceController)) {
      expect(route.scopes).toEqual(['backups:admin']);
      expect(route.throttled || route.route.startsWith('GET ')).toBe(true);
    }
  });

  it.each<[string, () => Promise<unknown>, () => void]>([
    [
      'overview',
      () => controller.overview('sub-1', 'item-1', REQUEST),
      () => expect(plans.overview).toHaveBeenLastCalledWith('sub-1', 'item-1', ACTOR),
    ],
    [
      'contentOptions',
      () => controller.contentOptions('sub-1', 'item-1', REQUEST),
      () => expect(plans.contentOptions).toHaveBeenLastCalledWith('sub-1', 'item-1', ACTOR),
    ],
    [
      'setup',
      () => controller.setup('sub-1', 'item-1', REQUEST),
      () => expect(plans.retrySetup).toHaveBeenLastCalledWith('sub-1', 'item-1', ACTOR),
    ],
    [
      'createPlan',
      () => controller.createPlan('sub-1', 'item-1', dto as never, REQUEST),
      () => expect(plans.create).toHaveBeenLastCalledWith('sub-1', 'item-1', dto, ACTOR),
    ],
    [
      'updatePlan',
      () => controller.updatePlan('sub-1', 'item-1', 'plan-1', dto as never, REQUEST),
      () => expect(plans.update).toHaveBeenLastCalledWith('sub-1', 'item-1', 'plan-1', dto, ACTOR),
    ],
    [
      'removePlan',
      () => controller.removePlan('sub-1', 'item-1', 'plan-1', REQUEST),
      () => expect(plans.remove).toHaveBeenLastCalledWith('sub-1', 'item-1', 'plan-1', ACTOR),
    ],
    [
      'runPlan',
      () => controller.runPlan('sub-1', 'item-1', 'plan-1', REQUEST),
      () => expect(plans.runNow).toHaveBeenLastCalledWith('sub-1', 'item-1', 'plan-1', ACTOR),
    ],
  ])('%s asks on behalf of the administrator', async (_name, ask, check) => {
    await ask();
    check();
  });

  it('never offers the recovery kit', () => {
    expect(routesOf(AdminBackupServiceController).some(({ route }) => route.includes('recovery'))).toBe(false);
  });
});
