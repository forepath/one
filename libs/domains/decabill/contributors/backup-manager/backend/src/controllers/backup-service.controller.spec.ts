import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/backup-controllers.testing';

import { BackupServiceController } from './backup-service.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('BackupServiceController', () => {
  const dto = { subscriptionItemId: 'item-1' };
  const plans = serviceMock(['overview', 'contentOptions', 'retrySetup', 'create', 'update', 'remove', 'runNow']);
  const runs = serviceMock(['recoveryKit']);
  const controller = new BackupServiceController(plans as never, runs as never);

  it('has these routes', () => {
    expect(routesOf(BackupServiceController).map(({ route }) => route)).toEqual([
      'GET /',
      'GET content-options',
      'POST setup',
      'POST plans',
      'PUT plans/:planId',
      'DELETE plans/:planId',
      'POST plans/:planId/run',
      'POST recovery-kit',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const { route, scopes, throttled } of routesOf(BackupServiceController)) {
      const reads = route.startsWith('GET ');

      expect(scopes).toEqual([reads ? 'backups:read' : 'backups:write']);
      expect(throttled || reads).toBe(true);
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
    [
      'recoveryKit',
      () => controller.recoveryKit('sub-1', 'item-1', dto as never, REQUEST),
      () => expect(runs.recoveryKit).toHaveBeenLastCalledWith('sub-1', 'item-1', dto, { userId: 'user-1' }),
    ],
  ])('%s asks on behalf of the customer', async (_name, ask, check) => {
    await ask();
    check();
  });
});
