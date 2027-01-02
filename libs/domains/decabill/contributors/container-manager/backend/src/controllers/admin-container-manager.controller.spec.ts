import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { listRoutes } from '../testing/routes.testing';

import { AdminContainerManagerController } from './admin-container-manager.controller';
import { ContainerManagerController } from './container-manager.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const ACTOR = { asAdmin: true, actorUserId: 'person' };
const DTO = {};

describe('AdminContainerManagerController', () => {
  const containers = { listContainers: jest.fn(), getStatsHistory: jest.fn(), getLogs: jest.fn() };
  const resources = { listResources: jest.fn() };
  const actions = {
    runContainerAction: jest.fn(),
    installDocker: jest.fn(),
    updateContainerLimits: jest.fn(),
    removeResource: jest.fn(),
  };
  const projects = {
    getFiles: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    redeploy: jest.fn(),
    remove: jest.fn(),
    getLimits: jest.fn(),
    updateLimits: jest.fn(),
  };
  const queries = { forService: jest.fn() };
  const controller = new AdminContainerManagerController(
    containers as never,
    resources as never,
    actions as never,
    projects as never,
    queries as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator', async () => {
    await controller.listContainers('subscriptionId', 'itemId', REQUEST);
    await controller.getStatsHistory('subscriptionId', 'itemId', 'containerId', '7d', REQUEST);
    await controller.getLogs('subscriptionId', 'itemId', 'containerId', '50', REQUEST);
    await controller.listResources('subscriptionId', 'itemId', REQUEST);
    await controller.runContainerAction('subscriptionId', 'itemId', 'containerId', 'stop', REQUEST);
    await controller.installDocker('subscriptionId', 'itemId', REQUEST);
    await controller.getComposeFiles('subscriptionId', 'itemId', 'name', REQUEST);
    await controller.createCompose('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.updateCompose('subscriptionId', 'itemId', 'name', DTO as never, REQUEST);
    await controller.redeployCompose('subscriptionId', 'itemId', 'name', DTO as never, REQUEST);
    await controller.removeCompose('subscriptionId', 'itemId', 'name', 'true', REQUEST);
    await controller.getSwarm('subscriptionId', 'itemId', REQUEST);
    await controller.updateContainerLimits('subscriptionId', 'itemId', 'containerId', DTO as never, REQUEST);
    await controller.getComposeLimits('subscriptionId', 'itemId', 'name', REQUEST);
    await controller.updateComposeLimits('subscriptionId', 'itemId', 'name', DTO as never, REQUEST);
    await controller.removeResource('subscriptionId', 'itemId', 'images', 'resourceId', REQUEST);

    expect(containers.listContainers).toHaveBeenCalledWith('subscriptionId', 'itemId', { asAdmin: true });
    expect(containers.getStatsHistory).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', {
      asAdmin: true,
      range: '7d',
    });
    expect(containers.getLogs).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', {
      asAdmin: true,
      tail: 50,
    });
    expect(resources.listResources).toHaveBeenCalledWith('subscriptionId', 'itemId', { asAdmin: true });
    expect(actions.runContainerAction).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', 'stop', {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(actions.installDocker).toHaveBeenCalledWith('subscriptionId', 'itemId', {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(projects.getFiles).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(projects.create).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(projects.update).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(projects.redeploy).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, {
      asAdmin: true,
      actorUserId: 'person',
    });
    expect(projects.remove).toHaveBeenCalledWith(
      'subscriptionId',
      'itemId',
      'name',
      { volumes: true },
      { asAdmin: true, actorUserId: 'person' },
    );
    expect(queries.forService).toHaveBeenCalledWith('subscriptionId', 'itemId', ACTOR);
    expect(actions.updateContainerLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', DTO, ACTOR);
    expect(projects.getLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', ACTOR);
    expect(projects.updateLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, ACTOR);
    expect(actions.removeResource).toHaveBeenCalledWith('subscriptionId', 'itemId', 'image', 'resourceId', {
      asAdmin: true,
      actorUserId: 'person',
    });
  });

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.listContainers('subscriptionId', 'itemId', {
        user: { id: 'person', roles: [UserRole.USER] },
      } as never),
    ).rejects.toThrow();
    await expect(controller.listContainers('subscriptionId', 'itemId')).rejects.toThrow();
    expect(containers.listContainers).not.toHaveBeenCalled();
  });

  it('refuses values that no route knows', async () => {
    await expect(controller.getStatsHistory('sub', 'item', 'web', '2d', REQUEST)).rejects.toThrow('range must be');
    await expect(controller.getLogs('sub', 'item', 'web', 'many', REQUEST)).rejects.toThrow('Invalid tail');
    await expect(controller.runContainerAction('sub', 'item', 'web', 'kill', REQUEST)).rejects.toThrow(
      'action must be',
    );
    await expect(controller.removeResource('sub', 'item', 'containers', 'web', REQUEST)).rejects.toThrow('Only images');
  });

  it('takes missing values as not given', async () => {
    await controller.getStatsHistory('sub', 'item', 'web', ' ', REQUEST);
    await controller.getLogs('sub', 'item', 'web', undefined, REQUEST);

    expect(containers.getStatsHistory.mock.calls[0][3]).not.toHaveProperty('range');
    expect(containers.getLogs.mock.calls[0][3].tail).toBeUndefined();
  });

  it('is only for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminContainerManagerController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const { route, scopes } of listRoutes(AdminContainerManagerController))
      expect([route, scopes.length]).toEqual([route, 1]);
  });

  it('offers the same operations as the controller for customers', () => {
    const names = (controllerClass: Parameters<typeof listRoutes>[0]): string[] =>
      listRoutes(controllerClass)
        .map(({ route }) => route)
        .sort();

    expect(names(AdminContainerManagerController)).toEqual(names(ContainerManagerController));
  });
});
