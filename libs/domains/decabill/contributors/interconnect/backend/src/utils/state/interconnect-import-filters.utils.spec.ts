import {
  member,
  NET_B,
  KEY_3,
  NET,
  baseInput,
  network,
  members,
  links,
  link,
} from '../../testing/interconnect-desired-state.testing';
import { type HostDesiredStateInput } from '../../types/interconnect-desired-state.types';

import { computeHostDesiredState } from './interconnect-desired-state.utils';
describe('interconnect-import-filters.utils', () => {
  it('drops imported peering prefixes that overlap the host underlay, its endpoints or its own network', () => {
    const peerGateway = member('pb', {
      networkId: NET_B,
      role: 'gateway',
      itemId: 'item-pb',
      ipv4Address: '10.201.0.1',
      publicKey: KEY_3,
    });
    const peering = {
      id: 'cccccccc-0000-4000-8000-000000000002',
      networkAId: NET,
      networkBId: NET_B,
      gatewayAMemberId: 'g',
      gatewayBMemberId: 'pb',
      prefixesA: ['10.30.0.0/24'],
      // Own announced subnet, own overlay, private underlay endpoint (10.0.0.3), primary network, one fine prefix.
      prefixesB: ['10.30.0.0/25', '10.200.3.0/28', '10.0.0.0/24', '172.16.0.0/24', '10.40.0.0/24'],
      linkId: 'pl',
      status: 'active' as const,
    };
    const input: HostDesiredStateInput = {
      ...baseInput,
      itemId: 'item-g',
      networks: [network, { ...network, id: NET_B, ipv4Cidr: '10.201.0.0/24', ipv6Cidr: null }],
      members: [...members, peerGateway],
      links: [...links, link('pl', 'g', 'pb', { peeringId: peering.id, endpointA: '203.0.113.30' })],
      peerings: [peering],
      underlayPrefixes: ['172.16.0.0/16'],
    };
    const state = computeHostDesiredState(input);
    const peeringLink = state.links.find((entry) => entry.peeringId === peering.id);

    expect(peeringLink?.wireguard?.allowedIps).toEqual(['10.201.0.1/32', '10.40.0.0/24']);
    expect(state.routes.map((route) => route.destination)).not.toEqual(expect.arrayContaining(['10.0.0.0/24']));
    expect(state.routes.filter((route) => route.interface === 'dic-pl000000').map((r) => r.destination)).toEqual([
      '10.201.0.1/32',
      '10.40.0.0/24',
    ]);
    expect(state.peeringPolicy[0].allowedRemote).toEqual(['10.201.0.1/32', '10.40.0.0/24']);
    expect(
      state.warnings
        .filter((warning) => warning.code === 'INTERCONNECT_PEERING_PREFIX_REJECTED')
        .map((warning) => warning.params?.['cidr']),
    ).toEqual(['10.30.0.0/25', '10.200.3.0/28', '10.0.0.0/24', '172.16.0.0/24']);

    // Hub h: the rejected prefixes are not routed towards the gateway either (its own subnet / overlay).
    const hub = computeHostDesiredState({ ...input, itemId: 'item-h', underlayPrefixes: [] });

    expect(hub.routes.map((route) => route.destination)).not.toEqual(
      expect.arrayContaining(['10.30.0.0/25', '10.200.3.0/28']),
    );
    expect(hub.routes).toContainEqual(expect.objectContaining({ destination: '10.40.0.0/24' }));
  });
});
