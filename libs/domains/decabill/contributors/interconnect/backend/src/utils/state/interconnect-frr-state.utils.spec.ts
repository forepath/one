import { baseInput, network, NET } from '../../testing/interconnect-desired-state.testing';

import { computeHostDesiredState } from './interconnect-desired-state.utils';
describe('interconnect-frr-state.utils', () => {
  it('computes FRR input for dynamic networks (gateway with BGP)', () => {
    const state = computeHostDesiredState({
      ...baseInput,
      itemId: 'item-g',
      networks: [{ ...network, mode: 'dynamic', asn: 4200000000, bfd: true }],
      bgpPeers: [
        {
          id: 'bbbbbbbb-0000-4000-8000-000000000001',
          networkId: NET,
          memberId: 'g',
          peerAddress: '192.0.2.1',
          peerAsn: 65001,
          bfd: true,
          passwordSet: true,
          description: 'office',
        },
      ],
      underlayPrefixes: ['10.0.0.0/16', '203.0.113.10/32'],
    });

    // OSPF hellos (multicast) must be inside the WireGuard AllowedIPs of dynamic mesh links.
    for (const link of state.links.filter((entry) => entry.wireguard)) {
      expect(link.wireguard?.allowedIps).toEqual(expect.arrayContaining(['224.0.0.5/32', '224.0.0.6/32']));
    }

    expect(state.frr).toEqual({
      networkId: NET,
      routerId: '10.200.3.3',
      asn: 4200000000,
      ospfArea: '0.0.0.0',
      bfd: true,
      ospfInterfaces: [{ interface: 'dic-a2000000', cost: 10 }],
      announced: [{ cidr: '10.30.0.0/24', metric: 100 }],
      overlays: ['10.200.3.0/24', 'fd12:3456:789a:1::/64'],
      bgpNeighbors: [
        {
          id: 'bbbbbbbb-0000-4000-8000-000000000001',
          address: '192.0.2.1',
          asn: 65001,
          bfd: true,
          passwordSet: true,
          description: 'office',
        },
      ],
      rejectPrefixes: ['0.0.0.0/0', '::/0', '10.0.0.0/16', '203.0.113.10/32'],
    });
    // Dynamic: no static IPv4 routes except to the peers (IPv6 is not routed by OSPF).
    expect(state.routes.filter((route) => !route.destination.includes(':')).every((route) => route.metric === 10)).toBe(
      true,
    );
  });
});
