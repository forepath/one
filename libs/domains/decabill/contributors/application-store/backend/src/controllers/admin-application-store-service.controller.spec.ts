import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { ACTOR_AS_ADMIN, REQUEST_AS_ADMIN, REQUEST_AS_CUSTOMER, serviceMock } from '../testing/controllers.testing';
import { listRoutes } from '../testing/routes.testing';

import { AdminApplicationStoreServiceController } from './admin-application-store-service.controller';

describe('AdminApplicationStoreServiceController', () => {
  const installations = serviceMock('create', 'preview', 'change', 'update', 'redeploy', 'remove');
  const queries = serviceMock('overview', 'hostOptionsOf', 'get', 'operations');
  const controller = new AdminApplicationStoreServiceController(installations as never, queries as never);
  const dto = { version: '1.1.0' } as never;

  it('passes requests on as an administrator', async () => {
    await controller.overview('sub', 'item', REQUEST_AS_ADMIN);
    await controller.hostOptions('sub', 'item', REQUEST_AS_ADMIN);
    await controller.create('sub', 'item', dto, REQUEST_AS_ADMIN);
    await controller.preview('sub', 'item', dto, REQUEST_AS_ADMIN);
    await controller.get('sub', 'item', 'app', REQUEST_AS_ADMIN);
    await controller.reveal('sub', 'item', 'app', REQUEST_AS_ADMIN);
    await controller.operations('sub', 'item', 'app', REQUEST_AS_ADMIN);
    await controller.change('sub', 'item', 'app', dto, REQUEST_AS_ADMIN);
    await controller.update('sub', 'item', 'app', dto, REQUEST_AS_ADMIN);
    await controller.redeploy('sub', 'item', 'app', REQUEST_AS_ADMIN);
    await controller.remove('sub', 'item', 'app', dto, REQUEST_AS_ADMIN);

    for (const method of [...Object.values(installations), ...Object.values(queries)]) {
      expect(method).toHaveBeenCalled();
      expect(method.mock.calls[0]).toContainEqual(ACTOR_AS_ADMIN);
      expect(method.mock.calls[0].slice(0, 2)).toEqual(['sub', 'item']);
    }

    expect(queries.get.mock.calls[1]).toEqual(['sub', 'item', 'app', ACTOR_AS_ADMIN, { reveal: true }]);
    expect(installations.update).toHaveBeenCalledWith('sub', 'item', 'app', '1.1.0', ACTOR_AS_ADMIN);
  });

  it('is only for administrators and managers', async () => {
    await expect(controller.overview('sub', 'item', REQUEST_AS_CUSTOMER)).rejects.toThrow();
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminApplicationStoreServiceController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const { route, scopes } of listRoutes(AdminApplicationStoreServiceController))
      expect([route, scopes]).toEqual([route, ['applications:admin']]);
  });
});
