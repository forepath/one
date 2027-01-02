import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, network, NETWORK_ID, summary } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectRoutingService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  it('switches to dynamic routing with a private ASN, refused when disabled or on foreign FRR', async () => {
    const { access, networks, members, summaries, services } = world;

    members.listByNetworkId.mockResolvedValue([member('m1')]);
    access.writableNetwork.mockResolvedValueOnce(network());

    const routing = await services.routing.updateRouting(NETWORK_ID, { mode: 'dynamic', bfd: true }, customer);

    expect(networks.save).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'dynamic', asn: 4_200_000_000, bfd: true }),
    );
    expect(routing.dynamicRoutingEnabled).toBe(true);

    access.writableNetwork.mockResolvedValueOnce(network());
    summaries.listByItemIds.mockResolvedValueOnce([summary({ frrForeign: true })]);
    await expect(services.routing.updateRouting(NETWORK_ID, { mode: 'dynamic' }, customer)).rejects.toThrow(
      'FRR configuration that Decabill did not write',
    );

    process.env['BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED'] = 'false';
    access.writableNetwork.mockResolvedValueOnce(network());

    try {
      await expect(services.routing.updateRouting(NETWORK_ID, { mode: 'dynamic' }, customer)).rejects.toThrow(
        'Dynamic routing is not available',
      );
    } finally {
      delete process.env['BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED'];
    }
  });
});
