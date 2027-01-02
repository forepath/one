import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectServiceController } from './admin-interconnect-service.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectServiceController', () => {
  const overview = serviceMock(['getOverview', 'refresh', 'retry']);
  const controller = new AdminInterconnectServiceController(overview as never);

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectServiceController).map(({ route }) => route)).toEqual([
      'GET /',
      'POST refresh',
      'POST retry',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectServiceController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectServiceController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('getOverview asks the service on behalf of the administrator', async () => {
    await controller.getOverview('sub-1', 'item-1', REQUEST);

    expect(overview.getOverview).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });

  it('refresh asks the service on behalf of the administrator', async () => {
    await controller.refresh('sub-1', 'item-1', REQUEST);

    expect(overview.refresh).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });

  it('retry asks the service on behalf of the administrator', async () => {
    await controller.retry('sub-1', 'item-1', REQUEST);

    expect(overview.retry).toHaveBeenCalledWith('sub-1', 'item-1', ACTOR);
  });
});
