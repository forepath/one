import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { ACTOR_AS_ADMIN, REQUEST_AS_ADMIN, REQUEST_AS_CUSTOMER, serviceMock } from '../testing/controllers.testing';
import { listRoutes } from '../testing/routes.testing';

import { AdminApplicationStoreController } from './admin-application-store.controller';

describe('AdminApplicationStoreController', () => {
  const repositories = serviceMock('list', 'create', 'change', 'delete', 'fetch');
  const catalog = serviceMock('listApps', 'icon', 'getTemplate');
  const queries = serviceMock('listAll');
  const installations = serviceMock('preview', 'create', 'change', 'update', 'redeploy', 'remove');
  const swarms = serviceMock('overview', 'get', 'operations');
  const moves = serviceMock('setWebEntry');
  const controller = new AdminApplicationStoreController(
    repositories as never,
    catalog as never,
    queries as never,
    installations as never,
    swarms as never,
    moves as never,
  );
  const dto = {} as never;

  beforeEach(() => jest.clearAllMocks());

  it('keeps the repositories', async () => {
    await controller.listRepositories(REQUEST_AS_ADMIN);
    await controller.createRepository(dto, REQUEST_AS_ADMIN);
    await controller.changeRepository('r1', dto, REQUEST_AS_ADMIN);
    await controller.deleteRepository('r1', REQUEST_AS_ADMIN);
    await controller.syncRepository('r1', REQUEST_AS_ADMIN);

    expect(repositories.list).toHaveBeenCalledTimes(1);
    expect(repositories.create).toHaveBeenCalledWith(dto);
    expect(repositories.change).toHaveBeenCalledWith('r1', dto);
    expect(repositories.delete).toHaveBeenCalledWith('r1');
    expect(repositories.fetch).toHaveBeenCalledWith('r1');
  });

  it('shows all applications, also those of the system', async () => {
    await controller.listApps(REQUEST_AS_ADMIN);
    await controller.getIcon('r1', 'shop', REQUEST_AS_ADMIN);
    await controller.getTemplate('r1', 'shop', '1.0.0', REQUEST_AS_ADMIN);
    await controller.listInstallations({}, REQUEST_AS_ADMIN);
    await controller.listInstallations({ userId: 'customer' }, REQUEST_AS_ADMIN);

    expect(catalog.listApps).toHaveBeenCalledWith({ includeSystem: true });
    expect(catalog.icon).toHaveBeenCalledWith('r1', 'shop');
    expect(catalog.getTemplate.mock.calls[0].slice(0, 3)).toEqual(['r1', 'shop', '1.0.0']);
    expect(queries.listAll.mock.calls).toEqual([[{}], [{ userId: 'customer' }]]);
  });

  it('changes applications in swarms as an administrator', async () => {
    await controller.swarmOverview('swarm', REQUEST_AS_ADMIN);
    await controller.setSwarmWebEntry('swarm', dto, REQUEST_AS_ADMIN);
    await controller.previewInSwarm('swarm', dto, REQUEST_AS_ADMIN);
    await controller.installInSwarm('swarm', dto, REQUEST_AS_ADMIN);
    await controller.getInSwarm('swarm', 'app', REQUEST_AS_ADMIN);
    await controller.revealInSwarm('swarm', 'app', REQUEST_AS_ADMIN);
    await controller.operationsInSwarm('swarm', 'app', REQUEST_AS_ADMIN);
    await controller.changeInSwarm('swarm', 'app', dto, REQUEST_AS_ADMIN);
    await controller.updateInSwarm('swarm', 'app', dto, REQUEST_AS_ADMIN);
    await controller.redeployInSwarm('swarm', 'app', REQUEST_AS_ADMIN);
    await controller.removeFromSwarm('swarm', 'app', dto, REQUEST_AS_ADMIN);

    for (const method of [...Object.values(installations), ...Object.values(swarms), moves.setWebEntry]) {
      expect(method.mock.calls[0][0]).toBe('swarm');
      expect(method.mock.calls[0]).toContainEqual(ACTOR_AS_ADMIN);
    }
  });

  it('is only for administrators and managers', async () => {
    await expect(controller.listRepositories(REQUEST_AS_CUSTOMER)).rejects.toThrow();
    await expect(controller.listApps(REQUEST_AS_CUSTOMER)).rejects.toThrow();
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminApplicationStoreController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const { route, scopes } of listRoutes(AdminApplicationStoreController))
      expect([route, scopes]).toEqual([route, ['applications:admin']]);
  });
});
