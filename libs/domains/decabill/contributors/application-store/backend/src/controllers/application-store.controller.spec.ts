import { ACTOR_AS_CUSTOMER, REQUEST_AS_CUSTOMER, serviceMock } from '../testing/controllers.testing';
import { listRoutes } from '../testing/routes.testing';

import { ApplicationStoreController } from './application-store.controller';

const REPOSITORY = '00000000-0000-4000-8000-00000000000b';

describe('ApplicationStoreController', () => {
  const catalog = serviceMock('listPublicApps', 'listApps', 'getApp', 'icon', 'getTemplate');
  const queries = serviceMock('targets', 'listForUser');
  const installations = serviceMock('preview', 'create', 'change', 'update', 'redeploy', 'remove');
  const swarms = serviceMock('targets', 'overview', 'get', 'operations');
  const moves = serviceMock('setWebEntry');
  const controller = new ApplicationStoreController(
    catalog as never,
    queries as never,
    installations as never,
    swarms as never,
    moves as never,
  );
  const dto = {} as never;

  beforeEach(() => jest.clearAllMocks());

  it('shows the catalog to customers, without applications of the system', async () => {
    await controller.listApps(REQUEST_AS_CUSTOMER);
    await controller.getApp(REPOSITORY, 'shop', REQUEST_AS_CUSTOMER);
    await controller.getIcon(REPOSITORY, 'shop', REQUEST_AS_CUSTOMER);
    await controller.getTemplate(REPOSITORY, 'shop', '1.0.0', REQUEST_AS_CUSTOMER);

    expect(catalog.listApps).toHaveBeenCalledWith();
    expect(catalog.getApp).toHaveBeenCalledWith(REPOSITORY, 'shop');
    expect(catalog.icon).toHaveBeenCalledWith(REPOSITORY, 'shop');
    expect(catalog.getTemplate).toHaveBeenCalledWith(REPOSITORY, 'shop', '1.0.0');
    await expect(controller.getApp(REPOSITORY, '../x', REQUEST_AS_CUSTOMER)).rejects.toThrow('Invalid application');
    await expect(controller.listApps()).rejects.toThrow('User not authenticated');
  });

  it('shows published applications to everybody', async () => {
    await expect(controller.listPublicApps()).resolves.toBe('listPublicApps');
  });

  it('lists only what belongs to the customer', async () => {
    const template = { repositoryId: REPOSITORY, app: 'shop', version: '1.0.0' };

    await controller.targets(REPOSITORY, 'shop', '1.0.0', REQUEST_AS_CUSTOMER);
    await controller.swarmTargets(undefined, undefined, undefined, REQUEST_AS_CUSTOMER);
    await controller.listInstallations(REQUEST_AS_CUSTOMER);

    expect(queries.targets).toHaveBeenCalledWith('person', template);
    expect(swarms.targets).toHaveBeenCalledWith('person', undefined);
    expect(queries.listForUser).toHaveBeenCalledWith('person');
  });

  it('changes applications in swarms as the customer', async () => {
    await controller.swarmOverview('swarm', REQUEST_AS_CUSTOMER);
    await controller.setSwarmWebEntry('swarm', dto, REQUEST_AS_CUSTOMER);
    await controller.previewInSwarm('swarm', dto, REQUEST_AS_CUSTOMER);
    await controller.installInSwarm('swarm', dto, REQUEST_AS_CUSTOMER);
    await controller.getInSwarm('swarm', 'app', REQUEST_AS_CUSTOMER);
    await controller.revealInSwarm('swarm', 'app', REQUEST_AS_CUSTOMER);
    await controller.operationsInSwarm('swarm', 'app', REQUEST_AS_CUSTOMER);
    await controller.changeInSwarm('swarm', 'app', dto, REQUEST_AS_CUSTOMER);
    await controller.updateInSwarm('swarm', 'app', dto, REQUEST_AS_CUSTOMER);
    await controller.redeployInSwarm('swarm', 'app', REQUEST_AS_CUSTOMER);
    await controller.removeFromSwarm('swarm', 'app', dto, REQUEST_AS_CUSTOMER);

    for (const method of [
      ...Object.values(installations),
      moves.setWebEntry,
      swarms.overview,
      swarms.get,
      swarms.operations,
    ]) {
      expect(method.mock.calls[0][0]).toBe('swarm');
      expect(method.mock.calls[0]).toContainEqual(ACTOR_AS_CUSTOMER);
    }

    expect(swarms.get.mock.calls[1][3]).toEqual({ reveal: true });
  });

  it('limits everything that changes or reveals something', () => {
    for (const { route, scopes, throttled } of listRoutes(ApplicationStoreController)) {
      if (route === 'GET public-apps') {
        expect([scopes, throttled]).toEqual([[], true]);
        continue;
      }

      const reads = route.startsWith('GET');

      expect([route, scopes, throttled]).toEqual([route, [reads ? 'applications:read' : 'applications:write'], !reads]);
    }
  });
});
