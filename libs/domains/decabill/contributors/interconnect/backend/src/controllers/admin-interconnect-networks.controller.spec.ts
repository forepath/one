import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectNetworksController } from './admin-interconnect-networks.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectNetworksController', () => {
  const networks = serviceMock(['listAdminNetworks', 'getNetwork', 'updateNetwork', 'deleteNetwork']);
  const serverMembers = serviceMock(['listJoinableServices']);
  const history = serviceMock(['listHistory']);
  const controller = new AdminInterconnectNetworksController(
    networks as never,
    serverMembers as never,
    history as never,
  );

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectNetworksController).map(({ route }) => route)).toEqual([
      'GET networks',
      'GET services',
      'GET networks/:networkId',
      'PATCH networks/:networkId',
      'DELETE networks/:networkId',
      'GET networks/:networkId/history',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectNetworksController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectNetworksController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('listNetworks asks the service on behalf of the administrator', async () => {
    await controller.listNetworks({} as never, REQUEST);

    expect(networks.listAdminNetworks).toHaveBeenCalledWith({});
  });

  it('listJoinableServices asks the service on behalf of the administrator', async () => {
    await controller.listJoinableServices({ userId: 'user-1' } as never, REQUEST);

    expect(serverMembers.listJoinableServices).toHaveBeenCalledWith('user-1', ACTOR);
  });

  it('getNetwork asks the service on behalf of the administrator', async () => {
    await controller.getNetwork('network-1', REQUEST);

    expect(networks.getNetwork).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('updateNetwork asks the service on behalf of the administrator', async () => {
    await controller.updateNetwork('network-1', {} as never, REQUEST);

    expect(networks.updateNetwork).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('deleteNetwork asks the service on behalf of the administrator', async () => {
    await controller.deleteNetwork('network-1', REQUEST);

    expect(networks.deleteNetwork).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('listHistory asks the service on behalf of the administrator', async () => {
    await controller.listHistory('network-1', REQUEST);

    expect(history.listHistory).toHaveBeenCalledWith('network-1', ACTOR);
  });
});
