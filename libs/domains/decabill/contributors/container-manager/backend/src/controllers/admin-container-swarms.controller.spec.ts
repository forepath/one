import { USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { listRoutes } from '../testing/routes.testing';

import { AdminContainerSwarmsController } from './admin-container-swarms.controller';
import { ContainerSwarmsController } from './container-swarms.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const ACTOR = { asAdmin: true, actorUserId: 'person' };
const DTO = { userId: 'user-1', nodes: 'nodes', services: 'services', replicas: 'replicas' };
const QUERY = { userId: 'user-1' } as never;

describe('AdminContainerSwarmsController', () => {
  const queries = { list: jest.fn(), options: jest.fn(), get: jest.fn(), history: jest.fn() };
  const lifecycle = {
    create: jest.fn(),
    update: jest.fn(),
    dissolve: jest.fn(),
    retry: jest.fn(),
    recoveryOptions: jest.fn(),
    recover: jest.fn(),
  };
  const swarmNodes = { addNodes: jest.fn(), updateNode: jest.fn(), removeNode: jest.fn() };
  const stackActions = {
    createStack: jest.fn(),
    getStack: jest.fn(),
    updateStack: jest.fn(),
    updateStackLimits: jest.fn(),
    redeployStack: jest.fn(),
    removeStack: jest.fn(),
    previewStack: jest.fn(),
  };
  const volumeActions = {
    listVolumes: jest.fn(),
    decideVolume: jest.fn(),
    moveVolume: jest.fn(),
    deleteVolume: jest.fn(),
  };
  const stackServices = {
    listServices: jest.fn(),
    scaleService: jest.fn(),
    restartService: jest.fn(),
    serviceLogs: jest.fn(),
  };
  const controller = new AdminContainerSwarmsController(
    queries as never,
    lifecycle as never,
    swarmNodes as never,
    stackActions as never,
    volumeActions as never,
    stackServices as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator', async () => {
    await controller.list(QUERY, REQUEST);
    await controller.options(QUERY, REQUEST);
    await controller.create(DTO as never, REQUEST);
    await controller.get('swarmId', REQUEST);
    await controller.update('swarmId', DTO as never, REQUEST);
    await controller.dissolve('swarmId', 'true', 'confirm', REQUEST);
    await controller.retry('swarmId', REQUEST);
    await controller.recoveryOptions('swarmId', REQUEST);
    await controller.recover('swarmId', DTO as never, REQUEST);
    await controller.history('swarmId', REQUEST);
    await controller.addNodes('swarmId', DTO as never, REQUEST);
    await controller.updateNode('swarmId', 'nodeId', DTO as never, REQUEST);
    await controller.removeNode('swarmId', 'nodeId', 'true', 'confirm', 'formerManager', REQUEST);
    await controller.createStack('swarmId', DTO as never, REQUEST);
    await controller.getStack('swarmId', 'stackId', REQUEST);
    await controller.updateStack('swarmId', 'stackId', DTO as never, REQUEST);
    await controller.updateStackLimits('swarmId', 'stackId', DTO as never, REQUEST);
    await controller.redeployStack('swarmId', 'stackId', REQUEST);
    await controller.removeStack('swarmId', 'stackId', REQUEST);
    await controller.previewStack('swarmId', DTO as never, REQUEST);
    await controller.listVolumes('swarmId', REQUEST);
    await controller.decideVolume('swarmId', 'volumeId', DTO as never, REQUEST);
    await controller.moveVolume('swarmId', 'volumeId', DTO as never, REQUEST);
    await controller.deleteVolume('swarmId', 'volumeId', 'confirm', REQUEST);
    await controller.listServices('swarmId', REQUEST);
    await controller.scaleService('swarmId', 'serviceId', DTO as never, REQUEST);
    await controller.restartService('swarmId', 'serviceId', REQUEST);
    await controller.serviceLogs('swarmId', 'serviceId', '50', REQUEST);

    expect(queries.list).toHaveBeenCalledWith(QUERY, ACTOR);
    expect(queries.options).toHaveBeenCalledWith('user-1');
    expect(lifecycle.create).toHaveBeenCalledWith(DTO, { ...ACTOR, userId: 'user-1' });
    expect(queries.get).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(lifecycle.update).toHaveBeenCalledWith('swarmId', DTO, ACTOR);
    expect(lifecycle.dissolve).toHaveBeenCalledWith(
      'swarmId',
      { force: true, confirm: 'confirm', formerManager: false },
      ACTOR,
    );
    expect(lifecycle.retry).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(lifecycle.recoveryOptions).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(lifecycle.recover).toHaveBeenCalledWith('swarmId', DTO, ACTOR);
    expect(queries.history).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(swarmNodes.addNodes).toHaveBeenCalledWith('swarmId', DTO.nodes, ACTOR);
    expect(swarmNodes.updateNode).toHaveBeenCalledWith('swarmId', 'nodeId', DTO, ACTOR);
    expect(swarmNodes.removeNode).toHaveBeenCalledWith(
      'swarmId',
      'nodeId',
      { force: true, confirm: 'confirm', formerManager: false },
      ACTOR,
    );
    expect(stackActions.createStack).toHaveBeenCalledWith('swarmId', DTO, ACTOR);
    expect(stackActions.getStack).toHaveBeenCalledWith('swarmId', 'stackId', ACTOR);
    expect(stackActions.updateStack).toHaveBeenCalledWith('swarmId', 'stackId', DTO, ACTOR);
    expect(stackActions.updateStackLimits).toHaveBeenCalledWith('swarmId', 'stackId', DTO.services, ACTOR);
    expect(stackActions.redeployStack).toHaveBeenCalledWith('swarmId', 'stackId', ACTOR);
    expect(stackActions.removeStack).toHaveBeenCalledWith('swarmId', 'stackId', ACTOR);
    expect(stackActions.previewStack).toHaveBeenCalledWith('swarmId', DTO, ACTOR);
    expect(volumeActions.listVolumes).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(volumeActions.decideVolume).toHaveBeenCalledWith('swarmId', 'volumeId', DTO, ACTOR);
    expect(volumeActions.moveVolume).toHaveBeenCalledWith('swarmId', 'volumeId', DTO, ACTOR);
    expect(volumeActions.deleteVolume).toHaveBeenCalledWith('swarmId', 'volumeId', 'confirm', ACTOR);
    expect(stackServices.listServices).toHaveBeenCalledWith('swarmId', ACTOR);
    expect(stackServices.scaleService).toHaveBeenCalledWith('swarmId', 'serviceId', DTO.replicas, ACTOR);
    expect(stackServices.restartService).toHaveBeenCalledWith('swarmId', 'serviceId', ACTOR);
    expect(stackServices.serviceLogs).toHaveBeenCalledWith('swarmId', 'serviceId', 50, ACTOR);
  });

  it('refuses customers and requests without a user', async () => {
    await expect(controller.list(QUERY, { user: { id: 'person', roles: [UserRole.USER] } } as never)).rejects.toThrow();
    await expect(controller.list(QUERY)).rejects.toThrow();
    expect(queries.list).not.toHaveBeenCalled();
  });

  it('is only for administrators and managers', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminContainerSwarmsController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const { route, scopes } of listRoutes(AdminContainerSwarmsController))
      expect([route, scopes.length]).toEqual([route, 1]);
  });

  it('offers the same operations as the controller for customers', () => {
    const names = (controllerClass: Parameters<typeof listRoutes>[0]): string[] =>
      listRoutes(controllerClass)
        .map(({ route }) => route)
        .sort();

    expect(names(AdminContainerSwarmsController)).toEqual(names(ContainerSwarmsController));
  });

  it('limits everything that asks servers', () => {
    for (const { route, throttled } of listRoutes(AdminContainerSwarmsController)) {
      // Asks all servers of the swarm at once, so it is limited although it only reads.
      const asksServers = route === 'GET swarms/:swarmId/recovery';

      expect([route, throttled]).toEqual([route, asksServers || !route.startsWith('GET ')]);
    }
  });
});
