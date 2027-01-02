import { createPeeringsWorld, NETWORK_B, peering } from '../../testing/interconnect-peerings.testing';
import { network, NETWORK_ID, OTHER_USER_ID, USER_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectGatewayPeeringsService', () => {
  const customer = { userId: USER_ID, actorUserId: USER_ID };

  it('ends the peerings of a gateway on both sides, and no others', async () => {
    const { networks, links, peerings, reconciler, events, audit, networkA, networkB, services } =
      await createPeeringsWorld();
    const own = peering({ id: 'own', status: 'active', networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' });

    Object.assign(reconciler, { itemIdsOfNetworks: jest.fn().mockResolvedValue(['item-1']) });
    peerings.listByNetworkId.mockResolvedValue([own, peering({ id: 'other', gatewayAMemberId: 'gw-x' })]);
    networks.listByIds.mockResolvedValue([networkA, networkB]);

    await services.gatewayPeerings.revokePeeringsOfGateway('gw-a', customer);

    expect(peerings.transitionStatus.mock.calls).toEqual([['own', ['pending', 'active'], 'revoked']]);
    expect(links.deleteByPeeringId).toHaveBeenCalledWith('own');
    expect(reconciler.trigger).toHaveBeenCalledWith(['item-1']);
    expect(events.peeringRevoked.mock.calls).toEqual([
      [USER_ID, { peeringId: 'own', networkId: NETWORK_ID }],
      [OTHER_USER_ID, { peeringId: 'own', networkId: NETWORK_B }],
    ]);
    expect(audit.record).toHaveBeenCalledWith(
      USER_ID,
      customer,
      expect.objectContaining({ resourceType: 'peering', action: 'revoke', resourceId: 'own' }),
    );
  });

  it('does nothing for a peering that somebody else has just ended, or a member that is gone', async () => {
    const { members, peerings, events, services } = await createPeeringsWorld();

    peerings.listByNetworkId.mockResolvedValue([peering()]);
    peerings.transitionStatus.mockResolvedValue(false);
    await services.gatewayPeerings.revokePeeringsOfGateway('gw-a', customer);

    members.findById.mockResolvedValue(null);
    await services.gatewayPeerings.revokePeeringsOfGateway('gw-a', customer);

    expect(events.peeringRevoked).not.toHaveBeenCalled();
    expect(peerings.listByNetworkId).toHaveBeenCalledTimes(1);
    expect(network().id).toBe(NETWORK_ID);
  });
});
