import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/backup-controllers.testing';

import { AdminBackupsController } from './admin-backups.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminBackupsController', () => {
  const dto = { subscriptionItemId: 'item-1' };
  const query = { keepData: 'true' as const, userId: 'user-2', path: '/srv', viaItemId: 'item-2' };
  const targets = serviceMock(['list', 'create', 'get', 'update', 'remove', 'setDefault', 'test']);
  const plans = serviceMock(['listServices']);
  const runs = serviceMock(['list', 'get', 'remove', 'cancel', 'browse']);
  const restores = serviceMock(['create', 'list', 'get', 'cancel']);
  const controller = new AdminBackupsController(targets as never, plans as never, runs as never, restores as never);

  it('has these routes', () => {
    expect(routesOf(AdminBackupsController).map(({ route }) => route)).toEqual([
      'GET services',
      'GET targets',
      'POST targets',
      'GET targets/:id',
      'PUT targets/:id',
      'DELETE targets/:id',
      'POST targets/:id/default',
      'POST targets/:id/test',
      'GET backups',
      'GET backups/:id',
      'DELETE backups/:id',
      'POST backups/:id/cancel',
      'GET backups/:id/browse',
      'POST backups/:id/restore',
      'GET restores',
      'GET restores/:id',
      'POST restores/:id/cancel',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminBackupsController)).toEqual([UserRole.ADMIN, UserRole.MANAGER]);

    for (const route of routesOf(AdminBackupsController)) {
      expect(route.scopes).toEqual(['backups:admin']);
      expect(route.throttled || route.route.startsWith('GET ')).toBe(true);
    }
  });

  it.each<[string, () => Promise<unknown>, () => void]>([
    [
      'listServices',
      () => controller.listServices(query, REQUEST),
      () => expect(plans.listServices).toHaveBeenLastCalledWith(ACTOR, 'user-2'),
    ],
    [
      'listTargets',
      () => controller.listTargets(query, REQUEST),
      () => expect(targets.list).toHaveBeenLastCalledWith(ACTOR, 'user-2'),
    ],
    [
      'createTarget',
      () => controller.createTarget(dto as never, REQUEST),
      () => expect(targets.create).toHaveBeenLastCalledWith(dto, ACTOR),
    ],
    [
      'getTarget',
      () => controller.getTarget('id-1', REQUEST),
      () => expect(targets.get).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'updateTarget',
      () => controller.updateTarget('id-1', dto as never, REQUEST),
      () => expect(targets.update).toHaveBeenLastCalledWith('id-1', dto, ACTOR),
    ],
    [
      'removeTarget',
      () => controller.removeTarget('id-1', REQUEST),
      () => expect(targets.remove).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'setDefaultTarget',
      () => controller.setDefaultTarget('id-1', REQUEST),
      () => expect(targets.setDefault).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'testTarget',
      () => controller.testTarget('id-1', dto as never, REQUEST),
      () => expect(targets.test).toHaveBeenLastCalledWith('id-1', 'item-1', ACTOR),
    ],
    [
      'listBackups',
      () => controller.listBackups(query, REQUEST),
      () => expect(runs.list).toHaveBeenLastCalledWith(query, ACTOR),
    ],
    [
      'getBackup',
      () => controller.getBackup('id-1', REQUEST),
      () => expect(runs.get).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'removeBackup',
      () => controller.removeBackup('id-1', query, REQUEST),
      () => expect(runs.remove).toHaveBeenLastCalledWith('id-1', true, ACTOR),
    ],
    [
      'cancelBackup',
      () => controller.cancelBackup('id-1', REQUEST),
      () => expect(runs.cancel).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'browseBackup',
      () => controller.browseBackup('id-1', query, REQUEST),
      () => expect(runs.browse).toHaveBeenLastCalledWith('id-1', '/srv', 'item-2', ACTOR),
    ],
    [
      'restoreBackup',
      () => controller.restoreBackup('id-1', dto as never, REQUEST),
      () => expect(restores.create).toHaveBeenLastCalledWith('id-1', dto, ACTOR),
    ],
    [
      'listRestores',
      () => controller.listRestores(query, REQUEST),
      () => expect(restores.list).toHaveBeenLastCalledWith(query, ACTOR),
    ],
    [
      'getRestore',
      () => controller.getRestore('id-1', REQUEST),
      () => expect(restores.get).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
    [
      'cancelRestore',
      () => controller.cancelRestore('id-1', REQUEST),
      () => expect(restores.cancel).toHaveBeenLastCalledWith('id-1', ACTOR),
    ],
  ])('%s asks on behalf of the administrator', async (_name, ask, check) => {
    await ask();
    check();
  });
});
