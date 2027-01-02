import { ACTOR_AS_CUSTOMER, REQUEST_AS_CUSTOMER, serviceMock } from '../testing/controllers.testing';
import { listRoutes } from '../testing/routes.testing';

import { AdminApplicationStoreServiceController } from './admin-application-store-service.controller';
import { ApplicationStoreServiceController } from './application-store-service.controller';

describe('ApplicationStoreServiceController', () => {
  const installations = serviceMock('create', 'preview', 'change', 'update', 'redeploy', 'remove');
  const queries = serviceMock('overview', 'hostOptionsOf', 'get', 'operations');
  const controller = new ApplicationStoreServiceController(installations as never, queries as never);
  const dto = { version: '1.1.0' } as never;

  it('passes requests on as the customer', async () => {
    await controller.overview('sub', 'item', REQUEST_AS_CUSTOMER);
    await controller.hostOptions('sub', 'item', REQUEST_AS_CUSTOMER);
    await controller.create('sub', 'item', dto, REQUEST_AS_CUSTOMER);
    await controller.preview('sub', 'item', dto, REQUEST_AS_CUSTOMER);
    await controller.get('sub', 'item', 'app', REQUEST_AS_CUSTOMER);
    await controller.reveal('sub', 'item', 'app', REQUEST_AS_CUSTOMER);
    await controller.operations('sub', 'item', 'app', REQUEST_AS_CUSTOMER);
    await controller.change('sub', 'item', 'app', dto, REQUEST_AS_CUSTOMER);
    await controller.update('sub', 'item', 'app', dto, REQUEST_AS_CUSTOMER);
    await controller.redeploy('sub', 'item', 'app', REQUEST_AS_CUSTOMER);
    await controller.remove('sub', 'item', 'app', dto, REQUEST_AS_CUSTOMER);

    expect(queries.overview).toHaveBeenCalledWith('sub', 'item', ACTOR_AS_CUSTOMER);
    expect(queries.hostOptionsOf).toHaveBeenCalledWith('sub', 'item', ACTOR_AS_CUSTOMER);
    expect(queries.get.mock.calls).toEqual([
      ['sub', 'item', 'app', ACTOR_AS_CUSTOMER],
      ['sub', 'item', 'app', ACTOR_AS_CUSTOMER, { reveal: true }],
    ]);
    expect(queries.operations).toHaveBeenCalledWith('sub', 'item', 'app', ACTOR_AS_CUSTOMER);
    expect(installations.create).toHaveBeenCalledWith('sub', 'item', dto, ACTOR_AS_CUSTOMER);
    expect(installations.preview).toHaveBeenCalledWith('sub', 'item', dto, ACTOR_AS_CUSTOMER);
    expect(installations.change).toHaveBeenCalledWith('sub', 'item', 'app', dto, ACTOR_AS_CUSTOMER);
    expect(installations.update).toHaveBeenCalledWith('sub', 'item', 'app', '1.1.0', ACTOR_AS_CUSTOMER);
    expect(installations.redeploy).toHaveBeenCalledWith('sub', 'item', 'app', ACTOR_AS_CUSTOMER);
    expect(installations.remove).toHaveBeenCalledWith('sub', 'item', 'app', dto, ACTOR_AS_CUSTOMER);
  });

  it('needs a user', async () => {
    await expect(controller.overview('sub', 'item')).rejects.toThrow('User not authenticated');
  });

  it('limits everything that changes or reveals something', () => {
    for (const { route, scopes, throttled } of listRoutes(ApplicationStoreServiceController)) {
      const reads = route.startsWith('GET');

      expect([route, scopes, throttled]).toEqual([route, [reads ? 'applications:read' : 'applications:write'], !reads]);
    }
  });

  it('offers the same operations as the controller for staff', () => {
    const routesOf = (type: Parameters<typeof listRoutes>[0]) => listRoutes(type).map(({ route }) => route);

    expect(routesOf(ApplicationStoreServiceController)).toEqual(routesOf(AdminApplicationStoreServiceController));
  });
});
