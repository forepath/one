import {
  createPeeringsWorld,
  peering,
  NETWORK_B,
  type PeeringsWorld,
} from '../../testing/interconnect-peerings.testing';
import { OTHER_USER_ID, USER_ID, NETWORK_ID, ITEM_ID, ITEM_2 } from '../../testing/interconnect-rows.testing';
const customerA = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectPeeringEndService', () => {
  let world: PeeringsWorld;

  beforeEach(async () => {
    world = await createPeeringsWorld();
  });

  it('revokes from either side: links removed, gateways reconciled, both owners notified', async () => {
    const { networks, links, peerings, reconciler, events, networkB, services } = world;

    peerings.findByNetworkIdAndId.mockResolvedValue(
      peering({ status: 'active', networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' }),
    );
    networks.findById.mockResolvedValue(networkB);

    await services.peeringEnd.revoke(NETWORK_ID, 'peering-1', customerA);

    expect(peerings.transitionStatus).toHaveBeenCalledWith('peering-1', ['pending', 'active'], 'revoked');
    expect(links.deleteByPeeringId).toHaveBeenCalledWith('peering-1');
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);
    // Only the other side is emailed (the revoking side triggered it).
    expect(events.peeringRevoked.mock.calls).toEqual([
      [USER_ID, expect.anything(), undefined],
      [OTHER_USER_ID, expect.anything(), { networkName: 'partner', peerNetworkName: 'office' }],
    ]);

    peerings.transitionStatus.mockResolvedValueOnce(false);
    await expect(services.peeringEnd.revoke(NETWORK_ID, 'peering-1', customerA)).rejects.toThrow(
      'The peering is no longer open',
    );
  });

  it('emails both sides on an administrator revocation, nobody for a pending invitation', async () => {
    const { networks, peerings, events, networkB, services } = world;

    peerings.findByNetworkIdAndId.mockResolvedValue(
      peering({ status: 'active', networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' }),
    );
    networks.findById.mockResolvedValue(networkB);

    await expect(
      services.peeringEnd.revoke(NETWORK_ID, 'peering-1', { asAdmin: true, actorUserId: 'admin' }),
    ).resolves.toBe(undefined);
    expect(events.peeringRevoked.mock.calls.map((call) => [call[0], call[2]])).toEqual([
      [USER_ID, { networkName: 'office', peerNetworkName: 'partner' }],
      [OTHER_USER_ID, { networkName: 'partner', peerNetworkName: 'office' }],
    ]);

    events.peeringRevoked.mockClear();
    peerings.findByNetworkIdAndId.mockResolvedValue(peering());
    await services.peeringEnd.revoke(NETWORK_ID, 'peering-1', customerA);
    expect(events.peeringRevoked.mock.calls).toEqual([[USER_ID, expect.anything(), undefined]]);
  });

  it('expires pending invitations', async () => {
    const { peerings, services } = world;

    peerings.listExpiredPending.mockResolvedValue([peering()]);

    expect(await services.peeringEnd.expirePending(new Date())).toBe(1);
  });
});
