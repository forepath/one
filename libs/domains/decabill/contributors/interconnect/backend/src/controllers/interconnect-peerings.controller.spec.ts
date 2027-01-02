import { UserRole } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { InterconnectPeeringsController } from './interconnect-peerings.controller';

const REQUEST = requestOf('user-1', UserRole.USER);
const ACTOR = { userId: 'user-1', actorUserId: 'user-1' };

describe('InterconnectPeeringsController', () => {
  const peeringPrefixes = serviceMock(['updatePrefixes', 'confirmPrefixes', 'rejectPrefixes']);
  const peeringEnd = serviceMock(['revoke']);
  const peerings = serviceMock(['listPeerings', 'createInvitation', 'accept']);
  const controller = new InterconnectPeeringsController(
    peeringPrefixes as never,
    peeringEnd as never,
    peerings as never,
  );

  it('has these routes', () => {
    expect(routesOf(InterconnectPeeringsController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/peerings',
      'POST networks/:networkId/peerings',
      'PUT networks/:networkId/peerings/:peeringId',
      'POST networks/:networkId/peerings/:peeringId/confirm-prefixes',
      'POST networks/:networkId/peerings/:peeringId/reject-prefixes',
      'DELETE networks/:networkId/peerings/:peeringId',
      'POST peerings/accept',
    ]);
  });

  it('needs the permission to read or to change, and limits how often something changes', () => {
    for (const route of routesOf(InterconnectPeeringsController)) {
      const reads = route.route.startsWith('GET ');

      expect(route.scopes).toEqual([reads ? 'interconnect:read' : 'interconnect:write']);
      expect(route.throttled).toBe(!reads);
    }
  });

  it('listPeerings asks the service on behalf of the customer', async () => {
    await controller.listPeerings('network-1', REQUEST);

    expect(peerings.listPeerings).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('createPeering asks the service on behalf of the customer', async () => {
    await controller.createPeering('network-1', {} as never, REQUEST);

    expect(peerings.createInvitation).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updatePeering asks the service on behalf of the customer', async () => {
    await controller.updatePeering('network-1', 'peering-1', {} as never, REQUEST);

    expect(peeringPrefixes.updatePrefixes).toHaveBeenCalledWith('network-1', 'peering-1', {}, ACTOR);
  });

  it('confirmPeeringPrefixes asks the service on behalf of the customer', async () => {
    await controller.confirmPeeringPrefixes('network-1', 'peering-1', REQUEST);

    expect(peeringPrefixes.confirmPrefixes).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });

  it('rejectPeeringPrefixes asks the service on behalf of the customer', async () => {
    await controller.rejectPeeringPrefixes('network-1', 'peering-1', REQUEST);

    expect(peeringPrefixes.rejectPrefixes).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });

  it('revokePeering asks the service on behalf of the customer', async () => {
    await controller.revokePeering('network-1', 'peering-1', REQUEST);

    expect(peeringEnd.revoke).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });

  it('acceptPeering asks the service on behalf of the customer', async () => {
    await controller.acceptPeering({} as never, REQUEST);

    expect(peerings.accept).toHaveBeenCalledWith({}, ACTOR);
  });
});
