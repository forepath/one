import { createPeeringsWorld, NETWORK_B, peering } from '../../testing/interconnect-peerings.testing';
import { ITEM_2, ITEM_ID, NETWORK_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectPeeringLookupService', () => {
  it('finds open peerings of a network only', async () => {
    const { peerings, services } = await createPeeringsWorld();

    peerings.findByNetworkIdAndId.mockResolvedValue(null);
    await expect(services.peeringLookup.getPeering(NETWORK_ID, 'peering-1')).rejects.toThrow('Peering not found');

    peerings.findByNetworkIdAndId.mockResolvedValue(peering({ status: 'revoked' }));
    await expect(services.peeringLookup.getOpenPeering(NETWORK_ID, 'peering-1')).rejects.toThrow('no longer open');

    peerings.findByNetworkIdAndId.mockResolvedValue(peering());
    await expect(services.peeringLookup.getOpenPeering(NETWORK_ID, 'peering-1')).resolves.toMatchObject({
      id: 'peering-1',
    });
  });

  it('knows the other network and the servers of both gateways', async () => {
    const { networks, services } = await createPeeringsWorld();
    const open = peering({ networkBId: NETWORK_B, gatewayBMemberId: 'gw-b' }) as never;

    await services.peeringLookup.findOtherNetwork(open, NETWORK_ID);
    expect(networks.findById).toHaveBeenLastCalledWith(NETWORK_B);
    await services.peeringLookup.findOtherNetwork(open, NETWORK_B);
    expect(networks.findById).toHaveBeenLastCalledWith(NETWORK_ID);
    await expect(services.peeringLookup.findOtherNetwork(peering() as never, NETWORK_ID)).resolves.toBeNull();
    await expect(services.peeringLookup.listGatewayItemIds(open)).resolves.toEqual([ITEM_ID, ITEM_2]);
  });
});
