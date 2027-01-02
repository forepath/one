import { UserRole, USERS_ROLES_KEY } from '@forepath/shared/backend/util-access';

import { requestOf, routesOf, serviceMock } from '../testing/interconnect-controllers.testing';

import { AdminInterconnectPeeringsController } from './admin-interconnect-peerings.controller';

const REQUEST = requestOf('admin-1', UserRole.ADMIN);
const ACTOR = { asAdmin: true, actorUserId: 'admin-1' };

describe('AdminInterconnectPeeringsController', () => {
  const peeringPrefixes = serviceMock(['updatePrefixes', 'confirmPrefixes', 'rejectPrefixes']);
  const peeringEnd = serviceMock(['revoke']);
  const peerings = serviceMock(['listPeerings', 'createInvitation']);
  const controller = new AdminInterconnectPeeringsController(
    peeringPrefixes as never,
    peeringEnd as never,
    peerings as never,
  );

  it('has these routes', () => {
    expect(routesOf(AdminInterconnectPeeringsController).map(({ route }) => route)).toEqual([
      'GET networks/:networkId/peerings',
      'POST networks/:networkId/peerings',
      'PUT networks/:networkId/peerings/:peeringId',
      'POST networks/:networkId/peerings/:peeringId/confirm-prefixes',
      'POST networks/:networkId/peerings/:peeringId/reject-prefixes',
      'DELETE networks/:networkId/peerings/:peeringId',
    ]);
  });

  it('is for administrators and managers, with the permission for administrators', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminInterconnectPeeringsController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);

    for (const route of routesOf(AdminInterconnectPeeringsController))
      expect(route.scopes).toEqual(['interconnect:admin']);
  });

  it('listPeerings asks the service on behalf of the administrator', async () => {
    await controller.listPeerings('network-1', REQUEST);

    expect(peerings.listPeerings).toHaveBeenCalledWith('network-1', ACTOR);
  });

  it('createPeering asks the service on behalf of the administrator', async () => {
    await controller.createPeering('network-1', {} as never, REQUEST);

    expect(peerings.createInvitation).toHaveBeenCalledWith('network-1', {}, ACTOR);
  });

  it('updatePeering asks the service on behalf of the administrator', async () => {
    await controller.updatePeering('network-1', 'peering-1', {} as never, REQUEST);

    expect(peeringPrefixes.updatePrefixes).toHaveBeenCalledWith('network-1', 'peering-1', {}, ACTOR);
  });

  it('confirmPeeringPrefixes asks the service on behalf of the administrator', async () => {
    await controller.confirmPeeringPrefixes('network-1', 'peering-1', REQUEST);

    expect(peeringPrefixes.confirmPrefixes).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });

  it('rejectPeeringPrefixes asks the service on behalf of the administrator', async () => {
    await controller.rejectPeeringPrefixes('network-1', 'peering-1', REQUEST);

    expect(peeringPrefixes.rejectPrefixes).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });

  it('revokePeering asks the service on behalf of the administrator', async () => {
    await controller.revokePeering('network-1', 'peering-1', REQUEST);

    expect(peeringEnd.revoke).toHaveBeenCalledWith('network-1', 'peering-1', ACTOR);
  });
});
