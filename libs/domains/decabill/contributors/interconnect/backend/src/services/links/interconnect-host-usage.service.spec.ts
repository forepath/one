import { ITEM_ID, NETWORK_ID, ITEM_2, link, network } from '../../testing/interconnect-rows.testing';
import { createTopologyWorld, type TopologyWorld } from '../../testing/interconnect-topology.testing';

describe('InterconnectHostUsageService', () => {
  let world: TopologyWorld;

  beforeEach(async () => {
    world = await createTopologyWorld();
  });

  it('leaves out UDP ports other add-ons use on the server and reports its own', async () => {
    const { portClaims, services } = world;

    portClaims.listClaimsOfOthers.mockImplementation(async (_ownKey, itemId) =>
      itemId === ITEM_ID
        ? [
            { protocol: 'udp', from: 51800, to: 51821, label: 'vpn' },
            { protocol: 'tcp', from: 51822, to: 51822, label: 'web' },
          ]
        : [],
    );

    const change = await services.topology.syncNetwork(NETWORK_ID);
    const own = (await services.hostUsage.listPortClaims(ITEM_ID)).map((claim) => claim.from);

    expect(change.created).toHaveLength(3);
    expect(own).toEqual([51822, 51823]);
    expect((await services.hostUsage.listPortClaims(ITEM_2)).map((claim) => claim.from)).toContain(51820);
  });

  it('reports its tunnels: WireGuard for any address, VXLAN and GRE only for the other server', async () => {
    const { saved, services } = world;

    saved.push(
      link('l1', 'a', 'b', { transport: 'wireguard', portA: 51820, portB: 51830, endpointB: '203.0.113.2' }),
      link('l2', 'b', 'a', { transport: 'vxlan', portA: 4789, portB: 4790, endpointA: '203.0.113.2' }),
      link('l3', 'a', 'c', { transport: 'gre', portA: null, portB: null, endpointB: '203.0.113.3' }),
      link('l4', 'a', 'c', { transport: 'vxlan', portA: 4791, portB: 4791, endpointB: null }),
    );

    expect(await services.hostUsage.listTunnels(ITEM_ID)).toEqual([
      { protocol: 'udp', port: 51820, peer: null },
      { protocol: 'udp', port: 4790, peer: '203.0.113.2' },
      { protocol: 'gre', peer: '203.0.113.3' },
    ]);
  });

  it('allocates VXLAN ports free on both hosts plus a VNI, GRE keys for GRE', async () => {
    const { networks, members, saved, a, b, services } = world;

    networks.findById.mockResolvedValue(network({ defaultTransport: 'vxlan' }));
    members.listByNetworkId.mockResolvedValue([a, b]);

    const [vxlan] = (await services.topology.syncNetwork(NETWORK_ID)).created;

    expect(vxlan.transport).toBe('vxlan');
    expect(vxlan.portA).toBe(vxlan.portB);
    expect(vxlan.vni).toBeGreaterThan(0);

    saved.length = 0;
    networks.findById.mockResolvedValue(network({ defaultTransport: 'gre' }));

    const [gre] = (await services.topology.syncNetwork(NETWORK_ID)).created;

    expect(gre).toMatchObject({ transport: 'gre', portA: null, portB: null });
    expect(gre.greKey).toBeGreaterThan(0);
  });
});
