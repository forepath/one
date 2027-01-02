import { link, NETWORK_ID } from '../../testing/interconnect-rows.testing';
import { createTopologyWorld, type TopologyWorld } from '../../testing/interconnect-topology.testing';

describe('InterconnectUnderlayService', () => {
  let world: TopologyWorld;

  beforeEach(async () => {
    world = await createTopologyWorld();
  });

  it('keeps pinned endpoints (overriding the underlay pin) and falls back for stale pins', async () => {
    const { members, links, a, b, services } = world;
    const pinned = link('pin', 'a', 'b', {
      endpointA: '10.0.0.2',
      endpointB: '10.0.0.3',
      underlay: 'private',
      underlayPinned: true,
      endpointPinA: '203.0.113.1',
      portA: 51820,
      portB: 51821,
    });

    members.listByNetworkId.mockResolvedValue([a, b]);
    links.listByNetworkId.mockResolvedValue([pinned]);

    expect((await services.topology.syncNetwork(NETWORK_ID)).updated).toEqual([pinned]);
    expect(pinned).toMatchObject({ underlay: 'public', endpointA: '203.0.113.1', endpointB: '203.0.113.2' });
    expect(await services.underlay.stalePinWarnings([pinned], [a, b])).toEqual([]);

    // The pinned address is gone: automatic choice again (private network shared) and a stale warning.
    pinned.endpointPinA = '198.51.100.77';
    pinned.underlayPinned = false;
    await services.topology.syncNetwork(NETWORK_ID);
    expect(pinned).toMatchObject({ underlay: 'private', endpointA: '10.0.0.2', endpointB: '10.0.0.3' });
    expect(await services.underlay.stalePinWarnings([pinned], [a, b])).toEqual([
      expect.objectContaining({
        code: 'INTERCONNECT_ENDPOINT_PIN_STALE',
        params: { linkId: 'pin', address: '198.51.100.77' },
      }),
    ]);
  });
});
