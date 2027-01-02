import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectRoutingController } from './admin-interconnect-routing.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectRoutingController', () => {
  const policy = serviceMock(['getPolicy', 'replacePolicy']);
  const routing = serviceMock(['getRouting', 'updateRouting']);
  const bgpPeers = serviceMock(['createBgpPeer', 'updateBgpPeer', 'deleteBgpPeer']);
  const controller = new AdminInterconnectRoutingController(policy as never, routing as never, bgpPeers as never);

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectRoutingController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/policy',
      'PUT networks/:networkId/policy',
      'GET networks/:networkId/routing',
      'PUT networks/:networkId/routing',
      'POST networks/:networkId/routing/bgp-peers',
      'PATCH networks/:networkId/routing/bgp-peers/:peerId',
      'DELETE networks/:networkId/routing/bgp-peers/:peerId',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectRoutingController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectRoutingController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('getPolicy asks the service on behalf of the administrator', async () => {
    await controller.getPolicy('network-1', REQUEST);

    expect(policy.getPolicy).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('replacePolicy asks the service on behalf of the administrator', async () => {
    await controller.replacePolicy('network-1', {} as never, REQUEST);

    expect(policy.replacePolicy).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('getRouting asks the service on behalf of the administrator', async () => {
    await controller.getRouting('network-1', REQUEST);

    expect(routing.getRouting).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('updateRouting asks the service on behalf of the administrator', async () => {
    await controller.updateRouting('network-1', {} as never, REQUEST);

    expect(routing.updateRouting).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('createBgpPeer asks the service on behalf of the administrator', async () => {
    await controller.createBgpPeer('network-1', {} as never, REQUEST);

    expect(bgpPeers.createBgpPeer).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updateBgpPeer asks the service on behalf of the administrator', async () => {
    await controller.updateBgpPeer('network-1', 'peer-1', {} as never, REQUEST);

    expect(bgpPeers.updateBgpPeer).toHaveBeenCalledWith('network-1', 'peer-1', {}, ACTOR);
  });

  it('deleteBgpPeer asks the service on behalf of the administrator', async () => {
    await controller.deleteBgpPeer('network-1', 'peer-1', REQUEST);

    expect(bgpPeers.deleteBgpPeer).toHaveBeenCalledWith('network-1', 'peer-1', ACTOR);
  });
});
