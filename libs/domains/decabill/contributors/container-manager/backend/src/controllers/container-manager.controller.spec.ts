import { UserRole } from '@forepath/shared/backend/util-access';

import { ContainerManagerController } from './container-manager.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const ACTOR = { userId: 'person', actorUserId: 'person' };
const DTO = {};

describe('ContainerManagerController', () => {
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
  const controller = new ContainerManagerController(
    containers as never,
    resources as never,
    actions as never,
    projects as never,
    queries as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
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

    expect(containers.listContainers).toHaveBeenCalledWith('subscriptionId', 'itemId', { userId: 'person' });
    expect(containers.getStatsHistory).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', {
      userId: 'person',
      range: '7d',
    });
    expect(containers.getLogs).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', {
      userId: 'person',
      tail: 50,
    });
    expect(resources.listResources).toHaveBeenCalledWith('subscriptionId', 'itemId', { userId: 'person' });
    expect(actions.runContainerAction).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', 'stop', {
      userId: 'person',
    });
    expect(actions.installDocker).toHaveBeenCalledWith('subscriptionId', 'itemId', { userId: 'person' });
    expect(projects.getFiles).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', { userId: 'person' });
    expect(projects.create).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO, { userId: 'person' });
    expect(projects.update).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, { userId: 'person' });
    expect(projects.redeploy).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, { userId: 'person' });
    expect(projects.remove).toHaveBeenCalledWith(
      'subscriptionId',
      'itemId',
      'name',
      { volumes: true },
      { userId: 'person' },
    );
    expect(queries.forService).toHaveBeenCalledWith('subscriptionId', 'itemId', ACTOR);
    expect(actions.updateContainerLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'containerId', DTO, ACTOR);
    expect(projects.getLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', ACTOR);
    expect(projects.updateLimits).toHaveBeenCalledWith('subscriptionId', 'itemId', 'name', DTO, ACTOR);
    expect(actions.removeResource).toHaveBeenCalledWith('subscriptionId', 'itemId', 'image', 'resourceId', {
      userId: 'person',
    });
  });

  it('refuses requests without a user', async () => {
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
});
