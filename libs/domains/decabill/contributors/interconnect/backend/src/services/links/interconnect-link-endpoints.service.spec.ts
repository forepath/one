import { createNetworksWorld, type NetworksWorld } from '../../testing/interconnect-networks.testing';
import { USER_ID, member, ITEM_2, link, NETWORK_ID, ITEM_ID } from '../../testing/interconnect-rows.testing';
const customer = { userId: USER_ID, actorUserId: USER_ID };

describe('InterconnectLinkEndpointsService', () => {
  let world: NetworksWorld;

  beforeEach(async () => {
    world = await createNetworksWorld();
  });

  describe('endpoint pins', () => {
    const infoA = {
      kind: 'server' as const,
      publicIpv4: '203.0.113.10',
      publicIpv6: '2001:db8:1::1',
      privateNetworks: [{ address: '10.0.0.2', cidr: '10.0.0.0/16', interface: 'enp7s0' }],
    };
    const infoB = {
      kind: 'server' as const,
      publicIpv4: '203.0.113.20',
      publicIpv6: null,
      privateNetworks: [{ address: '10.0.0.3', cidr: '10.0.0.0/16', interface: 'enp7s0' }],
    };

    beforeEach(() => {
      const { members, topology } = world;

      members.listByIds.mockResolvedValue([member('a'), member('b', { itemId: ITEM_2 })]);
      topology.endpointInfos.mockResolvedValue(
        new Map<string, unknown>([
          ['a', infoA],
          ['b', infoB],
        ]),
      );
    });

    it('pins an end, picks the other end in the same private network and rebuilds the link', async () => {
      const { links, topology, reconciler, services } = world;

      links.findById.mockResolvedValue(
        link('l1', 'a', 'b', { underlayPinned: true, pskEnabled: true, pskGeneration: 2, pskAppliedA: 2 }),
      );

      await services.links.updateLink(NETWORK_ID, 'l1', { endpointA: '10.0.0.2' }, customer);

      expect(links.save).toHaveBeenLastCalledWith(
        expect.objectContaining({
          endpointPinA: '10.0.0.2',
          endpointPinB: null,
          underlay: 'private',
          underlayPinned: false,
          endpointA: '10.0.0.2',
          endpointB: '10.0.0.3',
          pskGeneration: 3,
        }),
      );
      expect(topology.refreshLinksOf).toHaveBeenCalledWith(['a']);
      expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID, ITEM_2]);

      // '' and null choose automatically again.
      links.findById.mockResolvedValue(link('l1', 'a', 'b', { endpointPinA: '10.0.0.2', endpointPinB: '10.0.0.3' }));
      await services.links.updateLink(NETWORK_ID, 'l1', { endpointA: '', endpointB: null }, customer);
      expect(links.save).toHaveBeenLastCalledWith(expect.objectContaining({ endpointPinA: null, endpointPinB: null }));
    });

    it('refuses addresses not detected on the server and unreachable combinations', async () => {
      const { links, services } = world;

      links.findById.mockResolvedValue(link('l1', 'a', 'b'));

      await expect(
        services.links.updateLink(NETWORK_ID, 'l1', { endpointA: '10.9.9.9' }, customer),
      ).rejects.toMatchObject({
        status: 400,
        response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_INVALID' }),
      });
      // Different families.
      await expect(
        services.links.updateLink(
          NETWORK_ID,
          'l1',
          { endpointA: '2001:db8:1::1', endpointB: '203.0.113.20' },
          customer,
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_UNREACHABLE' }),
      });
      // b has no public IPv6 address.
      await expect(
        services.links.updateLink(NETWORK_ID, 'l1', { endpointA: '2001:db8:1::1' }, customer),
      ).rejects.toMatchObject({ status: 409 });
      expect(links.save).not.toHaveBeenCalled();
    });

    it('refuses pins for external devices', async () => {
      const { members, links, topology, services } = world;

      links.findById.mockResolvedValue(link('l1', 'a', 'x'));
      members.listByIds.mockResolvedValue([member('a'), member('x', { kind: 'external', itemId: null })]);
      topology.endpointInfos.mockResolvedValue(
        new Map<string, unknown>([
          ['a', infoA],
          ['x', { kind: 'external', endpointHost: null }],
        ]),
      );

      await expect(
        services.links.updateLink(NETWORK_ID, 'l1', { endpointB: '203.0.113.20' }, customer),
      ).rejects.toMatchObject({
        status: 400,
        response: expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_INVALID' }),
      });
      await expect(
        services.links.updateLink(NETWORK_ID, 'l1', { endpointA: '203.0.113.10' }, customer),
      ).resolves.toMatchObject({ endpointPinA: '203.0.113.10', endpointA: '203.0.113.10' });
    });

    it('lists candidates per end (none for external devices and the other end of a peering link)', async () => {
      const { members, links, topology, services } = world;

      links.findById.mockResolvedValue(link('l1', 'a', 'b'));

      const result = await services.linkEndpoints.listEndpointCandidates(NETWORK_ID, 'l1', customer);

      expect(result.a).toEqual([
        { address: '203.0.113.10', family: 'ipv4', kind: 'public', interface: null, cidr: null },
        { address: '2001:db8:1::1', family: 'ipv6', kind: 'public', interface: null, cidr: null },
        { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
      ]);
      expect(result.b.map((candidate) => candidate.address)).toEqual(['203.0.113.20', '10.0.0.3']);

      const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';

      links.findById.mockResolvedValue(link('pl', 'a', 'b', { peeringId: 'peering-1' }));
      members.listByIds.mockResolvedValue([member('a'), member('b', { networkId: NETWORK_B, itemId: ITEM_2 })]);

      const peering = await services.linkEndpoints.listEndpointCandidates(NETWORK_ID, 'pl', customer);

      expect(peering.b).toEqual([]);
      expect(peering.a).toHaveLength(3);
      expect(topology.endpointInfos).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'a' })]);
      expect(
        (await services.linkEndpoints.listEndpointCandidates(NETWORK_ID, 'pl', { asAdmin: true, actorUserId: 'admin' }))
          .b,
      ).toHaveLength(2);
    });

    it('lets the managing side of a peering link pin its own end only', async () => {
      const { members, links, services } = world;
      const NETWORK_B = 'aaaaaaaa-0000-4000-8000-0000000000b2';

      links.findById.mockResolvedValue(link('pl', 'a', 'b', { peeringId: 'peering-1' }));
      members.listByIds.mockResolvedValue([member('a'), member('b', { networkId: NETWORK_B, itemId: ITEM_2 })]);

      await expect(
        services.links.updateLink(NETWORK_ID, 'pl', { endpointB: '10.0.0.3' }, customer),
      ).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({ code: 'INTERCONNECT_PEERING_LINK_READ_ONLY' }),
      });
      await expect(
        services.links.updateLink(NETWORK_ID, 'pl', { endpointA: '203.0.113.10' }, customer),
      ).resolves.toMatchObject({ id: 'pl' });
      expect(links.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ endpointPinA: '203.0.113.10', endpointB: '203.0.113.20' }),
      );
    });

    it('reports stale pins on the network detail', async () => {
      const { topology, services } = world;

      topology.stalePinWarnings.mockResolvedValue([
        { code: 'INTERCONNECT_ENDPOINT_PIN_STALE', params: { linkId: 'l1', address: '10.0.0.9' }, message: 'x' },
      ]);

      expect((await services.networks.getNetwork(NETWORK_ID, customer)).warnings).toEqual([
        expect.objectContaining({ code: 'INTERCONNECT_ENDPOINT_PIN_STALE' }),
      ]);
    });
  });
});
