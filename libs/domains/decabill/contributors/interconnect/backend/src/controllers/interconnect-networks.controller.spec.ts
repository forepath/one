import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { InterconnectNetworksController } from './interconnect-networks.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('InterconnectNetworksController', () => {
  const networks = serviceMock(['listNetworks', 'createNetwork', 'getNetwork', 'updateNetwork', 'deleteNetwork']);
  const serverMembers = serviceMock(['listJoinableServices']);
  const history = serviceMock(['listHistory']);
  const controller = new InterconnectNetworksController(networks as never, serverMembers as never, history as never);

  it('has these routes', () => {
    expect(routesOf(InterconnectNetworksController).map(({ route }) => route)).toEqual([
      'GET networks',
      'GET services',
      'POST networks',
      'GET networks/:networkId',
      'PATCH networks/:networkId',
      'DELETE networks/:networkId',
      'GET networks/:networkId/history',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const route of routesOf(InterconnectNetworksController)) {
      const reads = route.route.startsWith('GET ');

      expect(route.scopes).toEqual([reads ? 'interconnect:read' : 'interconnect:write']);
      expect(route.throttled).toBe(!reads);
    }
  });

  it('listNetworks asks the service on behalf of the customer', async () => {
    await controller.listNetworks(REQUEST);

    expect(networks.listNetworks).toHaveBeenCalledWith(ACTOR);
  });

  it('listJoinableServices asks the service on behalf of the customer', async () => {
    await controller.listJoinableServices(REQUEST);

    expect(serverMembers.listJoinableServices).toHaveBeenCalledWith('user-1', ACTOR);
  });

  it('createNetwork asks the service on behalf of the customer', async () => {
    await controller.createNetwork({} as never, REQUEST);

    expect(networks.createNetwork).toHaveBeenCalledWith({}, ACTOR);
  });

  it('getNetwork asks the service on behalf of the customer', async () => {
    await controller.getNetwork('network-1', REQUEST);

    expect(networks.getNetwork).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('updateNetwork asks the service on behalf of the customer', async () => {
    await controller.updateNetwork('network-1', {} as never, REQUEST);

    expect(networks.updateNetwork).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('deleteNetwork asks the service on behalf of the customer', async () => {
    await controller.deleteNetwork('network-1', REQUEST);

    expect(networks.deleteNetwork).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('listHistory asks the service on behalf of the customer', async () => {
    await controller.listHistory('network-1', REQUEST);

    expect(history.listHistory).toHaveBeenCalledWith('network-1', ACTOR);
  });
});
