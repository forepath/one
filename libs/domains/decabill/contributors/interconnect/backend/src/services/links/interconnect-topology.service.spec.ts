import {
  NETWORK_ID,
  ITEM_ID,
  ITEM_2,
  link,
  summary,
  member,
  KEY_X,
  network,
} from '../../testing/interconnect-rows.testing';
import { createTopologyWorld, ITEM_3, type TopologyWorld } from '../../testing/interconnect-topology.testing';

describe('InterconnectTopologyService', () => {
  let world: TopologyWorld;

  beforeEach(async () => {
    world = await createTopologyWorld();
  });

  it('creates a full mesh with unique interface names and ports per host, private underlay when shared', async () => {
    const { services } = world;
    const change = await services.topology.syncNetwork(NETWORK_ID);

    expect(change.created).toHaveLength(3);
    expect(new Set(change.created.map((entry) => entry.interfaceName)).size).toBe(3);
    expect(change.created.every((entry) => /^dic-[0-9a-f]{8}$/.test(entry.interfaceName))).toBe(true);

    const ab = change.created.find((entry) => entry.memberAId === 'a' && entry.memberBId === 'b');

    expect(ab).toMatchObject({
      underlay: 'private',
      endpointA: '10.0.0.2',
      endpointB: '10.0.0.3',
      transport: 'wireguard',
    });

    const ac = change.created.find((entry) => entry.memberAId === 'a' && entry.memberBId === 'c');

    // c has no cached host state: the provider's public IP.
    expect(ac).toMatchObject({ underlay: 'public', endpointA: '203.0.113.1', endpointB: '203.0.113.3' });
    // Host a has two links: two different listen ports.
    expect(ab?.portA).not.toBe(ac?.portA);
    expect(change.itemIds.sort()).toEqual([ITEM_ID, ITEM_2, ITEM_3].sort());
  });

  it('removes links no longer wanted and keeps the rest', async () => {
    const { members, links, a, b, services } = world;
    const stale = link('stale', 'a', 'z');

    members.listByNetworkId.mockResolvedValue([a, b]);
    links.listByNetworkId.mockResolvedValue([
      link('keep', 'a', 'b', { endpointA: '10.0.0.2', endpointB: '10.0.0.3', underlay: 'private' }),
      stale,
    ]);

    const change = await services.topology.syncNetwork(NETWORK_ID);

    expect(links.deleteByIds).toHaveBeenCalledWith(['stale']);
    expect(change.created).toEqual([]);
    expect(change.removed).toEqual([stale]);
  });

  it('rotates the pre-shared key when the reconciler rebuilds a link (endpoint change), not when unchanged', async () => {
    const { members, links, summaries, a, b, services } = world;
    const keyed = { pskEnabled: true, pskGeneration: 2, pskAppliedA: 2, pskAppliedB: 2 };
    const current = link('keep', 'a', 'b', {
      endpointA: '10.0.0.2',
      endpointB: '10.0.0.3',
      underlay: 'private',
      portA: 51820,
      portB: 51821,
      ...keyed,
    });

    members.listByNetworkId.mockResolvedValue([a, b]);
    links.listByNetworkId.mockResolvedValue([current]);

    expect((await services.topology.syncNetwork(NETWORK_ID)).updated).toEqual([]);
    expect(current.pskGeneration).toBe(2);

    // The private network of b is gone: the link moves to the public underlay (rebuilt).
    summaries.listByItemIds.mockResolvedValue([
      summary({ itemId: ITEM_ID, publicIpv4: '203.0.113.1' }),
      summary({ itemId: ITEM_2, publicIpv4: '203.0.113.2' }),
    ]);

    const change = await services.topology.syncNetwork(NETWORK_ID);

    expect(change.updated).toEqual([current]);
    expect(current).toMatchObject({ underlay: 'public', endpointB: '203.0.113.2', pskGeneration: 3 });
  });

  it('uses WireGuard to external devices with their fixed endpoint', async () => {
    const { networks, members, services } = world;
    const hub = member('a', { itemId: ITEM_ID, role: 'hub' });
    const device = member('x', {
      kind: 'external',
      itemId: null,
      subscriptionId: null,
      publicKey: KEY_X,
      endpointHost: '198.51.100.9',
      listenPort: 51999,
    });

    networks.findById.mockResolvedValue(network({ defaultTransport: 'gre' }));
    members.listByNetworkId.mockResolvedValue([hub, device]);

    const [created] = (await services.topology.syncNetwork(NETWORK_ID)).created;

    expect(created).toMatchObject({
      transport: 'wireguard',
      endpointA: '203.0.113.1',
      endpointB: '198.51.100.9',
      portB: 51999,
    });
    expect(created.portA).toBeGreaterThanOrEqual(51820);
  });
});
