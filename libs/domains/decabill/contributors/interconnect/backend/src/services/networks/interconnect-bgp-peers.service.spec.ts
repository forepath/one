import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, NETWORK_ID, ITEM_ID, KEY_B } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectBgpPeersService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('keeps BGP passwords transit only (flag stored, value in memory)', async () => {
    const { members, bgp, reconciler, secrets, services } = world;

    members.findByIdAndNetworkId.mockResolvedValue(member('m1', { role: 'gateway' }));

    const peer = await services.bgpPeers.createBgpPeer(
      NETWORK_ID,
      { memberId: 'm1', peerAddress: '192.0.2.1', peerAsn: 65001, password: 's3cret' },
      customer,
    );

    expect(peer).toMatchObject({ passwordSet: true, peerAsn: 65001 });
    expect(JSON.stringify(peer)).not.toContain('s3cret');
    expect(JSON.stringify(bgp.save.mock.calls)).not.toContain('s3cret');
    expect(secrets.bgpPassword(peer.id)).toBe('s3cret');
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);

    members.findByIdAndNetworkId.mockResolvedValue(member('m2', { role: 'member', publicKey: KEY_B }));
    await expect(
      services.bgpPeers.createBgpPeer(
        NETWORK_ID,
        { memberId: 'm2', peerAddress: '192.0.2.2', peerAsn: 65001 },
        customer,
      ),
    ).rejects.toThrow('BGP neighbors belong to gateway servers');
  });
});
