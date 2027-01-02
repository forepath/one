import { PortClaimsService } from '../../../contributor-host/port-claims.service';

import {
  ITEM_2,
  ITEM_ID,
  KEY_X,
  NETWORK_ID,
  SUB_2,
  item,
  link,
  member,
  mockOf,
  network,
  summary,
} from './__fixtures__/interconnect-service.fixtures';
import { InterconnectTopologyService } from './interconnect-topology.service';

const ITEM_3 = 'cccccccc-0000-4000-8000-000000000003';

describe('InterconnectTopologyService', () => {
  let networks: Record<string, jest.Mock>;
  let members: Record<string, jest.Mock>;
  let links: Record<string, jest.Mock>;
  let summaries: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let saved: ReturnType<typeof link>[];
  let portClaims: PortClaimsService;
  let service: InterconnectTopologyService;
  const a = member('a', { itemId: ITEM_ID });
  const b = member('b', { itemId: ITEM_2, subscriptionId: SUB_2, ipv4Address: '10.200.0.2' });
  const c = member('c', { itemId: ITEM_3, ipv4Address: '10.200.0.3' });

  beforeEach(() => {
    saved = [];
    networks = mockOf(['findById', 'findByIds'], { findById: network(), findByIds: [network()] });
    members = mockOf(['findByNetworkId', 'findByItemId', 'findByIds'], { findByNetworkId: [a, b, c] });
    members.findByItemId.mockImplementation(async (itemId: string) =>
      [a, b, c].filter((entry) => entry.itemId === itemId),
    );
    links = mockOf(['findByNetworkId', 'findByMemberIds', 'deleteByIds', 'save', 'saveMany'], { findByNetworkId: [] });
    links['build'] = jest.fn((params) =>
      link(params.id, params.memberAId, params.memberBId, { ...params, portA: null, portB: null }),
    );
    links.save.mockImplementation(async (entity) => {
      saved.push(entity);

      return entity;
    });
    links.findByMemberIds.mockImplementation(async (ids: string[]) =>
      saved.filter((entry) => ids.includes(entry.memberAId) || ids.includes(entry.memberBId)),
    );
    summaries = mockOf(['findByItemIds'], {
      findByItemIds: [
        summary({
          itemId: ITEM_ID,
          publicIpv4: '203.0.113.1',
          privateNetworks: [
            { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.2', family: 'ipv4', providerMatch: true },
          ],
        }),
        summary({
          itemId: ITEM_2,
          publicIpv4: '203.0.113.2',
          privateNetworks: [
            { interface: 'enp7s0', cidr: '10.0.0.0/16', address: '10.0.0.3', family: 'ipv4', providerMatch: true },
          ],
        }),
      ],
    });
    items = mockOf(['findByIdAndSubscriptionId'], {
      findByIdAndSubscriptionId: item({ serverInfoSnapshot: { publicIp: '203.0.113.3' } }),
    });
    portClaims = new PortClaimsService();
    service = new InterconnectTopologyService(
      networks as never,
      members as never,
      links as never,
      summaries as never,
      items as never,
      portClaims,
    );
  });

  it('leaves out UDP ports other add-ons use on the server and reports its own', async () => {
    portClaims.register('application-store', {
      listPortClaims: async (itemId) =>
        itemId === ITEM_ID
          ? [
              { protocol: 'udp', from: 51800, to: 51821, label: 'vpn' },
              { protocol: 'tcp', from: 51822, to: 51822, label: 'web' },
            ]
          : [],
    });

    const change = await service.syncNetwork(NETWORK_ID);
    const own = (await service.portClaims(ITEM_ID)).map((claim) => claim.from);

    expect(change.created).toHaveLength(3);
    expect(own).toEqual([51822, 51823]);
    expect((await service.portClaims(ITEM_2)).map((claim) => claim.from)).toContain(51820);
  });

  it('reports its tunnels: WireGuard for any address, VXLAN and GRE only for the other server', async () => {
    saved.push(
      link('l1', 'a', 'b', { transport: 'wireguard', portA: 51820, portB: 51830, endpointB: '203.0.113.2' }),
      link('l2', 'b', 'a', { transport: 'vxlan', portA: 4789, portB: 4790, endpointA: '203.0.113.2' }),
      link('l3', 'a', 'c', { transport: 'gre', portA: null, portB: null, endpointB: '203.0.113.3' }),
      link('l4', 'a', 'c', { transport: 'vxlan', portA: 4791, portB: 4791, endpointB: null }),
    );

    expect(await service.tunnels(ITEM_ID)).toEqual([
      { protocol: 'udp', port: 51820, peer: null },
      { protocol: 'udp', port: 4790, peer: '203.0.113.2' },
      { protocol: 'gre', peer: '203.0.113.3' },
    ]);
  });

  it('creates a full mesh with unique interface names and ports per host, private underlay when shared', async () => {
    const change = await service.syncNetwork(NETWORK_ID);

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
    const stale = link('stale', 'a', 'z');

    members.findByNetworkId.mockResolvedValue([a, b]);
    links.findByNetworkId.mockResolvedValue([
      link('keep', 'a', 'b', { endpointA: '10.0.0.2', endpointB: '10.0.0.3', underlay: 'private' }),
      stale,
    ]);

    const change = await service.syncNetwork(NETWORK_ID);

    expect(links.deleteByIds).toHaveBeenCalledWith(['stale']);
    expect(change.created).toEqual([]);
    expect(change.removed).toEqual([stale]);
  });

  it('rotates the pre-shared key when the reconciler rebuilds a link (endpoint change), not when unchanged', async () => {
    const keyed = { pskEnabled: true, pskGeneration: 2, pskAppliedA: 2, pskAppliedB: 2 };
    const current = link('keep', 'a', 'b', {
      endpointA: '10.0.0.2',
      endpointB: '10.0.0.3',
      underlay: 'private',
      portA: 51820,
      portB: 51821,
      ...keyed,
    });

    members.findByNetworkId.mockResolvedValue([a, b]);
    links.findByNetworkId.mockResolvedValue([current]);

    expect((await service.syncNetwork(NETWORK_ID)).updated).toEqual([]);
    expect(current.pskGeneration).toBe(2);

    // The private network of b is gone: the link moves to the public underlay (rebuilt).
    summaries.findByItemIds.mockResolvedValue([
      summary({ itemId: ITEM_ID, publicIpv4: '203.0.113.1' }),
      summary({ itemId: ITEM_2, publicIpv4: '203.0.113.2' }),
    ]);

    const change = await service.syncNetwork(NETWORK_ID);

    expect(change.updated).toEqual([current]);
    expect(current).toMatchObject({ underlay: 'public', endpointB: '203.0.113.2', pskGeneration: 3 });
  });

  it('allocates VXLAN ports free on both hosts plus a VNI, GRE keys for GRE', async () => {
    networks.findById.mockResolvedValue(network({ defaultTransport: 'vxlan' }));
    members.findByNetworkId.mockResolvedValue([a, b]);

    const [vxlan] = (await service.syncNetwork(NETWORK_ID)).created;

    expect(vxlan.transport).toBe('vxlan');
    expect(vxlan.portA).toBe(vxlan.portB);
    expect(vxlan.vni).toBeGreaterThan(0);

    saved = [];
    networks.findById.mockResolvedValue(network({ defaultTransport: 'gre' }));

    const [gre] = (await service.syncNetwork(NETWORK_ID)).created;

    expect(gre).toMatchObject({ transport: 'gre', portA: null, portB: null });
    expect(gre.greKey).toBeGreaterThan(0);
  });

  it('uses WireGuard to external devices with their fixed endpoint', async () => {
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
    members.findByNetworkId.mockResolvedValue([hub, device]);

    const [created] = (await service.syncNetwork(NETWORK_ID)).created;

    expect(created).toMatchObject({
      transport: 'wireguard',
      endpointA: '203.0.113.1',
      endpointB: '198.51.100.9',
      portB: 51999,
    });
    expect(created.portA).toBeGreaterThanOrEqual(51820);
  });

  it('keeps pinned endpoints (overriding the underlay pin) and falls back for stale pins', async () => {
    const pinned = link('pin', 'a', 'b', {
      endpointA: '10.0.0.2',
      endpointB: '10.0.0.3',
      underlay: 'private',
      underlayPinned: true,
      endpointPinA: '203.0.113.1',
      portA: 51820,
      portB: 51821,
    });

    members.findByNetworkId.mockResolvedValue([a, b]);
    links.findByNetworkId.mockResolvedValue([pinned]);

    expect((await service.syncNetwork(NETWORK_ID)).updated).toEqual([pinned]);
    expect(pinned).toMatchObject({ underlay: 'public', endpointA: '203.0.113.1', endpointB: '203.0.113.2' });
    expect(await service.stalePinWarnings([pinned], [a, b])).toEqual([]);

    // The pinned address is gone: automatic choice again (private network shared) and a stale warning.
    pinned.endpointPinA = '198.51.100.77';
    pinned.underlayPinned = false;
    await service.syncNetwork(NETWORK_ID);
    expect(pinned).toMatchObject({ underlay: 'private', endpointA: '10.0.0.2', endpointB: '10.0.0.3' });
    expect(await service.stalePinWarnings([pinned], [a, b])).toEqual([
      expect.objectContaining({
        code: 'INTERCONNECT_ENDPOINT_PIN_STALE',
        params: { linkId: 'pin', address: '198.51.100.77' },
      }),
    ]);
  });
});
