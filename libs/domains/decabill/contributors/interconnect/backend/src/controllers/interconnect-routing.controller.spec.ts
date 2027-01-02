import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { InterconnectRoutingController } from './interconnect-routing.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('InterconnectRoutingController', () => {
  const policy = serviceMock(['getPolicy', 'replacePolicy']);
  const routing = serviceMock(['getRouting', 'updateRouting']);
  const bgpPeers = serviceMock(['createBgpPeer', 'updateBgpPeer', 'deleteBgpPeer']);
  const controller = new InterconnectRoutingController(policy as never, routing as never, bgpPeers as never);

  it('has these routes', () => {
    expect(routesOf(InterconnectRoutingController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/policy',
      'PUT networks/:networkId/policy',
      'GET networks/:networkId/routing',
      'PUT networks/:networkId/routing',
      'POST networks/:networkId/routing/bgp-peers',
      'PATCH networks/:networkId/routing/bgp-peers/:peerId',
      'DELETE networks/:networkId/routing/bgp-peers/:peerId',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const route of routesOf(InterconnectRoutingController)) {
      const reads = route.route.startsWith('GET ');

      expect(route.scopes).toEqual([reads ? 'interconnect:read' : 'interconnect:write']);
      expect(route.throttled).toBe(!reads);
    }
  });

  it('getPolicy asks the service on behalf of the customer', async () => {
    await controller.getPolicy('network-1', REQUEST);

    expect(policy.getPolicy).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('replacePolicy asks the service on behalf of the customer', async () => {
    await controller.replacePolicy('network-1', {} as never, REQUEST);

    expect(policy.replacePolicy).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('getRouting asks the service on behalf of the customer', async () => {
    await controller.getRouting('network-1', REQUEST);

    expect(routing.getRouting).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('updateRouting asks the service on behalf of the customer', async () => {
    await controller.updateRouting('network-1', {} as never, REQUEST);

    expect(routing.updateRouting).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('createBgpPeer asks the service on behalf of the customer', async () => {
    await controller.createBgpPeer('network-1', {} as never, REQUEST);

    expect(bgpPeers.createBgpPeer).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updateBgpPeer asks the service on behalf of the customer', async () => {
    await controller.updateBgpPeer('network-1', 'peer-1', {} as never, REQUEST);

    expect(bgpPeers.updateBgpPeer).toHaveBeenCalledWith('network-1', 'peer-1', {}, ACTOR);
  });

  it('deleteBgpPeer asks the service on behalf of the customer', async () => {
    await controller.deleteBgpPeer('network-1', 'peer-1', REQUEST);

    expect(bgpPeers.deleteBgpPeer).toHaveBeenCalledWith('network-1', 'peer-1', ACTOR);
  });
});
