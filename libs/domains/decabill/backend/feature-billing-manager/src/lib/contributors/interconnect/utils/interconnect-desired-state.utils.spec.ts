import { HOST_PUBLIC_KEY, PEER_PUBLIC_KEY } from './__fixtures__/interconnect-detect.fixtures';
import {
  collapseCidrs,
  computeExternalPeerConfig,
  computeHostDesiredState,
  externalPrimaryServerId,
  INTERCONNECT_HOST_REF,
  transitMemberIds,
  unreachableSubnets,
  type DesiredLink,
  type DesiredMember,
  type DesiredNetwork,
  type HostDesiredStateInput,
} from './interconnect-desired-state.utils';

const NET = 'aaaaaaaa-0000-4000-8000-000000000001';
const NET_B = 'aaaaaaaa-0000-4000-8000-000000000002';
const KEY_3 = 'q1yG4k3C3Y0r3gUzJXDGfXzq5O1l8nQn5p0JmJfQe1Y=';
const KEY_X = 'mF2s1F3b3m0yK7zq2xY6m3qP8dVq6nXx8wq1r9t5a2E=';
const network: DesiredNetwork = {
  id: NET,
  ipv4Cidr: '10.200.3.0/24',
  ipv6Cidr: 'fd12:3456:789a:1::/64',
  mode: 'static',
  defaultPolicy: 'allow',
  mtu: null,
  asn: null,
  ospfArea: '0.0.0.0',
  bfd: false,
};

function member(id: string, overrides: Partial<DesiredMember>): DesiredMember {
  return {
    id,
    networkId: NET,
    kind: 'server',
    role: 'member',
    itemId: `item-${id}`,
    ipv4Address: '10.200.3.1',
    ipv6Address: null,
    publicKey: HOST_PUBLIC_KEY,
    status: 'active',
    ...overrides,
  };
}

function link(id: string, a: string, b: string, overrides: Partial<DesiredLink> = {}): DesiredLink {
  return {
    id,
    networkId: NET,
    peeringId: null,
    memberAId: a,
    memberBId: b,
    transport: 'wireguard',
    underlay: 'public',
    endpointA: `203.0.113.${a.length + 9}`,
    endpointB: '203.0.113.20',
    portA: 51820,
    portB: 51821,
    interfaceName: `dic-${id.padEnd(8, '0')}`,
    vni: null,
    greKey: null,
    pskEnabled: false,
    ...overrides,
  };
}

// Hub h (item-h), spoke s (item-s), gateway g (item-g) announcing 10.30.0.0/24, external x.
const members: DesiredMember[] = [
  member('h', { role: 'hub', ipv4Address: '10.200.3.1', ipv6Address: 'fd12:3456:789a:1::1' }),
  member('s', { ipv4Address: '10.200.3.2', publicKey: PEER_PUBLIC_KEY }),
  member('g', { role: 'gateway', ipv4Address: '10.200.3.3', publicKey: KEY_3 }),
  member('x', { kind: 'external', itemId: null, ipv4Address: '10.200.3.4', publicKey: KEY_X }),
];
const links: DesiredLink[] = [
  link('a1', 'h', 's', { endpointA: '203.0.113.10', endpointB: '203.0.113.20' }),
  link('a2', 'g', 'h', {
    transport: 'vxlan',
    underlay: 'private',
    endpointA: '10.0.0.3',
    endpointB: '10.0.0.2',
    portA: 51830,
    portB: 51830,
    vni: 4242,
    underlayMtu: 1450,
  }),
  link('a3', 'h', 'x', { endpointA: '203.0.113.10', endpointB: null, portB: null }),
];
const baseInput: Omit<HostDesiredStateInput, 'itemId'> = {
  networks: [network],
  members,
  links,
  subnets: [{ id: 'sub1', networkId: NET, memberId: 'g', cidr: '10.30.0.0/24', metric: 100, interface: 'enp7s0' }],
  policyRules: [
    {
      networkId: NET,
      action: 'deny',
      protocol: 'tcp',
      portFrom: 22,
      portTo: 22,
      sourceKind: 'member',
      sourceRef: 'x',
      destinationKind: 'any',
      destinationRef: null,
      comment: 'no ssh',
    },
    {
      networkId: NET,
      action: 'allow',
      protocol: 'any',
      portFrom: null,
      portTo: null,
      sourceKind: 'member',
      sourceRef: 'gone',
      destinationKind: 'any',
      destinationRef: null,
      comment: '',
    },
  ],
};

describe('interconnect-desired-state.utils', () => {
  it('collapses nested ranges and duplicates', () => {
    expect(collapseCidrs(['10.0.0.1/32', '10.0.0.0/24', '10.0.0.0/24', 'fd00::1/128', 'bad'])).toEqual([
      '10.0.0.0/24',
      'fd00::1/128',
    ]);
  });

  it('uses hubs, else gateways, as transit', () => {
    expect([...transitMemberIds(NET, members)]).toEqual(['h']);
    expect([
      ...transitMemberIds(
        NET,
        members.map((m) => (m.id === 'h' ? { ...m, role: 'member' as const } : m)),
      ),
    ]).toEqual(['g']);
  });

  describe('hub', () => {
    const state = computeHostDesiredState({ ...baseInput, itemId: 'item-h' });

    it('has one link per peer with WireGuard / VXLAN parameters', () => {
      expect(state.memberIds).toEqual(['h']);
      expect(state.links.map((entry) => [entry.interfaceName, entry.transport, entry.mtu])).toEqual([
        ['dic-a1000000', 'wireguard', 1420],
        ['dic-a2000000', 'vxlan', 1400],
        ['dic-a3000000', 'wireguard', 1420],
      ]);
      const spoke = state.links[0];

      expect(spoke.wireguard).toEqual({
        publicKey: PEER_PUBLIC_KEY,
        endpoint: '203.0.113.20:51821',
        allowedIps: ['10.200.3.2/32'],
        keepalive: 25,
      });
      expect(spoke.listenPort).toBe(51820);
      expect(state.links[1]).toMatchObject({ local: '10.0.0.2', remote: '10.0.0.3', vni: 4242, listenPort: 51830 });
      expect(state.links[2].wireguard?.endpoint).toBeNull();
    });

    it('accepts mesh traffic in DOCKER-USER only on Docker hosts with links', () => {
      expect(state.dockerForward).toBe(false);
      expect(computeHostDesiredState({ ...baseInput, itemId: 'item-h', dockerDetected: true }).dockerForward).toBe(
        true,
      );
      expect(computeHostDesiredState({ ...baseInput, itemId: 'item-none', dockerDetected: true }).dockerForward).toBe(
        false,
      );
    });

    it('assigns the overlay address on every link and routes peers and announced subnets', () => {
      expect(state.addresses).toContainEqual({ interface: 'dic-a1000000', cidr: '10.200.3.1/32' });
      expect(state.addresses).toContainEqual({ interface: 'dic-a1000000', cidr: 'fd12:3456:789a:1::1/128' });
      expect(state.routes).toContainEqual({ destination: '10.200.3.2/32', interface: 'dic-a1000000', metric: 10 });
      expect(state.routes).toContainEqual({ destination: '10.30.0.0/24', interface: 'dic-a2000000', metric: 100 });
      expect(state.routes.some((route) => route.destination === '10.200.3.0/24')).toBe(false);
    });

    it('owns the underlay openings, mesh input and forwarding', () => {
      expect(state.openings).toContainEqual(
        expect.objectContaining({
          ref: 'a1',
          protocol: 'udp',
          portFrom: 51820,
          source: '203.0.113.20/32',
          chain: 'input',
        }),
      );
      expect(state.openings).toContainEqual(
        expect.objectContaining({ ref: 'a2', protocol: 'udp', portFrom: 51830, source: '10.0.0.3/32' }),
      );
      // External member roams: the port is open from anywhere.
      expect(state.openings).toContainEqual(expect.objectContaining({ ref: 'a3', protocol: 'udp', source: null }));
      expect(state.openings).toContainEqual(
        expect.objectContaining({ ref: INTERCONNECT_HOST_REF, chain: 'input', inInterface: 'dic-*' }),
      );
      expect(state.openings).toContainEqual(
        expect.objectContaining({ ref: 'h', chain: 'forward', inInterface: 'dic-*', outInterface: 'dic-*' }),
      );
      expect(state.entries).toEqual([
        { ref: INTERCONNECT_HOST_REF, kind: 'forwarding', family: 'ipv4' },
        { ref: INTERCONNECT_HOST_REF, kind: 'forwarding', family: 'ipv6' },
      ]);
      expect(state.forwarding).toEqual({ ipv4: true, ipv6: true });
    });

    it('resolves the policy and drops rules whose member is gone', () => {
      expect(state.policy).toHaveLength(1);
      expect(state.policy[0]).toMatchObject({ networkId: NET, defaultPolicy: 'allow', forwards: true });
      expect(state.policy[0].rules).toEqual([
        {
          action: 'drop',
          protocol: 'tcp',
          portFrom: 22,
          portTo: 22,
          sources: ['10.200.3.4/32'],
          destinations: null,
          comment: 'no ssh',
        },
      ]);
    });
  });

  describe('spoke', () => {
    const state = computeHostDesiredState({ ...baseInput, itemId: 'item-s' });

    it('routes the network and remote subnets through its hub and allows them on the hub link', () => {
      expect(state.links).toHaveLength(1);
      // The hub's own addresses are inside the network ranges (collapsed).
      expect(state.links[0].wireguard?.allowedIps).toEqual(['10.200.3.0/24', 'fd12:3456:789a:1::/64', '10.30.0.0/24']);
      expect(state.routes).toContainEqual({ destination: '10.200.3.0/24', interface: 'dic-a1000000', metric: 200 });
      expect(state.routes).toContainEqual({ destination: '10.30.0.0/24', interface: 'dic-a1000000', metric: 300 });
      expect(state.forwarding).toEqual({ ipv4: false, ipv6: false });
      expect(state.openings.some((opening) => opening.chain === 'forward')).toBe(false);
      expect(state.policy[0].forwards).toBe(false);
    });

    it('opens one interface per link for firewalld', () => {
      const exact = computeHostDesiredState({ ...baseInput, itemId: 'item-s', exactInterfaceOpenings: true });

      expect(exact.openings.filter((opening) => opening.inInterface)).toEqual([
        expect.objectContaining({ ref: 'a1', inInterface: 'dic-a1000000', chain: 'input' }),
      ]);
    });
  });

  describe('gateway', () => {
    const state = computeHostDesiredState({ ...baseInput, itemId: 'item-g' });

    it('forwards between the mesh and its subnet interface', () => {
      expect(state.openings).toContainEqual(
        expect.objectContaining({ chain: 'forward', inInterface: 'dic-*', outInterface: 'enp7s0' }),
      );
      expect(state.openings).toContainEqual(
        expect.objectContaining({ chain: 'forward', inInterface: 'enp7s0', outInterface: 'dic-*' }),
      );
    });

    it('never routes the peer underlay endpoint into the tunnel', () => {
      const withUnderlaySubnet = computeHostDesiredState({
        ...baseInput,
        itemId: 'item-h',
        subnets: [{ id: 'sub2', networkId: NET, memberId: 'g', cidr: '10.0.0.0/16', metric: 100 }],
        networks: [{ ...network, mode: 'dynamic', asn: 4200000000 }],
      });
      const vxlan = withUnderlaySubnet.links.find((entry) => entry.transport === 'vxlan');
      const wg = withUnderlaySubnet.links.find((entry) => entry.interfaceName === 'dic-a1000000');

      expect(vxlan).toBeDefined();
      expect(wg?.wireguard?.allowedIps).toContain('10.0.0.0/16');
      expect(withUnderlaySubnet.warnings).toContainEqual(
        expect.objectContaining({
          code: 'INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS',
          params: expect.objectContaining({ cidr: '10.0.0.0/16' }),
          message: expect.stringContaining('contains the peer endpoint'),
        }),
      );

      for (const entry of withUnderlaySubnet.links) {
        if (entry.wireguard && entry.remote) {
          expect(entry.wireguard.allowedIps.some((cidr) => cidr === '10.0.0.0/16' && entry.remote === '10.0.0.3')).toBe(
            false,
          );
        }
      }
    });
  });

  describe('subnets behind an external device', () => {
    const deviceSubnet = { id: 'sub-x', networkId: NET, memberId: 'x', cidr: '10.201.0.0/24', metric: 100 };
    const input = { ...baseInput, subnets: [...baseInput.subnets, deviceSubnet] };
    // Second hub: linked to everyone, the device included.
    const hub2 = member('h2', { role: 'hub', ipv4Address: '10.200.3.5', publicKey: KEY_3 });
    const twoHubs = {
      ...input,
      members: [hub2, ...members],
      links: [link('b1', 'h2', 's'), ...links, link('b2', 'h2', 'x', { endpointB: null, portB: null })],
    };
    const dynamic = { ...network, mode: 'dynamic' as const, asn: 4200000000 };

    it('routes them over the link of the device and allows them there', () => {
      const hub = computeHostDesiredState({ ...input, itemId: 'item-h' });

      expect(hub.routes).toContainEqual({ destination: '10.201.0.0/24', interface: 'dic-a3000000', metric: 100 });
      expect(hub.links[2].wireguard?.allowedIps).toEqual(['10.200.3.4/32', '10.201.0.0/24']);

      const spoke = computeHostDesiredState({ ...input, itemId: 'item-s' });

      expect(spoke.routes).toContainEqual(
        expect.objectContaining({ destination: '10.201.0.0/24', interface: 'dic-a1000000' }),
      );
      expect(spoke.links[0].wireguard?.allowedIps).toContain('10.201.0.0/24');
    });

    it('prefers the hub the device accepts forwarded traffic from', () => {
      expect(externalPrimaryServerId('x', twoHubs.members, twoHubs.links)).toBe('h');

      const { routes } = computeHostDesiredState({ ...twoHubs, itemId: 'item-s' });
      const best = (destination: string) =>
        routes.filter((route) => route.destination === destination).sort((a, b) => a.metric - b.metric)[0]?.interface;

      // The other hub's link comes first in the list, the device still is reached through its primary one.
      expect(best('10.201.0.0/24')).toBe('dic-a1000000');
      expect(best('10.200.3.4/32')).toBe('dic-a1000000');
    });

    it('announces them (and the device) from one linked server in dynamic networks', () => {
      const state = (itemId: string) => computeHostDesiredState({ ...twoHubs, networks: [dynamic], itemId });

      expect(state('item-h').routes).toContainEqual({
        destination: '10.201.0.0/24',
        interface: 'dic-a3000000',
        metric: 100,
      });
      expect(state('item-h').frr?.announced).toEqual([
        { cidr: '10.201.0.0/24', metric: 100 },
        // Hubs announce the servers linked to them, the device only its primary hub.
        { cidr: '10.200.3.2/32', metric: 100 },
        { cidr: '10.200.3.3/32', metric: 100 },
        { cidr: '10.200.3.4/32', metric: 100 },
      ]);
      expect(state('item-h2').frr?.announced).toEqual([{ cidr: '10.200.3.2/32', metric: 100 }]);
      expect(state('item-s').frr?.announced).toEqual([]);
      expect(state('item-s').routes.some((route) => route.destination === '10.201.0.0/24')).toBe(false);
    });

    it('drops a subnet that overlaps a network of the server, there only', () => {
      const conflicted = computeHostDesiredState({ ...input, itemId: 'item-s', underlayPrefixes: ['10.201.0.0/16'] });

      expect(conflicted.routes.some((route) => route.destination === '10.201.0.0/24')).toBe(false);
      expect(conflicted.links[0].wireguard?.allowedIps).not.toContain('10.201.0.0/24');
      expect(conflicted.warnings).toEqual([
        expect.objectContaining({
          code: 'INTERCONNECT_SUBNET_REJECTED',
          params: { subnetId: 'sub-x', cidr: '10.201.0.0/24', conflict: '10.201.0.0/16' },
        }),
      ]);
      // The own endpoint of a link is protected as well.
      const endpoint = computeHostDesiredState({
        ...baseInput,
        itemId: 'item-h',
        subnets: [{ ...deviceSubnet, cidr: '203.0.113.0/24' }],
      });

      expect(endpoint.routes.some((route) => route.destination === '203.0.113.0/24')).toBe(false);
    });

    it('never sends them into the tunnel of the device itself', () => {
      const config = computeExternalPeerConfig({ memberId: 'x', networks: [network], ...input });

      expect(config?.peers[0].allowedIps).toContain('10.30.0.0/24');
      expect(config?.peers[0].allowedIps).not.toContain('10.201.0.0/24');
    });

    it('sends the subnets of a linked gateway to that gateway, everything else to the primary hub', () => {
      const config = computeExternalPeerConfig({
        memberId: 'x',
        networks: [network],
        ...input,
        links: [link('c1', 'g', 'x', { endpointB: null }), ...links],
      });

      expect(config?.peers.map((peer) => [peer.memberId, peer.allowedIps])).toEqual([
        ['g', ['10.200.3.3/32', '10.30.0.0/24']],
        ['h', ['10.200.3.0/24', 'fd12:3456:789a:1::/64']],
      ]);
    });
  });

  it('finds announced subnets the server has no route to', () => {
    const subnets = [{ cidr: '10.30.0.0/24' }, { cidr: '10.40.0.0/24' }, { cidr: '10.50.0.0/16' }];

    expect(
      unreachableSubnets(subnets, [
        { destination: 'default', device: 'eth0' },
        { destination: '0.0.0.0/0', device: 'eth0' },
        { destination: '10.30.0.0/16', device: 'enp7s0' },
        { destination: '10.40.0.0/24', device: 'dic-a1000000' },
        { destination: '10.50.0.7', device: 'docker0' },
      ]),
    ).toEqual([{ cidr: '10.40.0.0/24' }]);
  });

  it('skips WireGuard peers without a public key and GRE without endpoints', () => {
    const state = computeHostDesiredState({
      ...baseInput,
      itemId: 'item-h',
      members: members.map((m) => (m.id === 's' ? { ...m, publicKey: null } : m)),
      links: [...links.slice(1), link('a4', 'h', 'x', { transport: 'gre', endpointB: null })],
    });

    expect(state.links.map((entry) => entry.interfaceName)).toEqual(['dic-a2000000', 'dic-a3000000']);
    expect(state.warnings).toContainEqual({
      code: 'INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING',
      params: { linkId: 'a4', transport: 'gre' },
      message: 'Link a4: gre needs both underlay endpoints',
    });
  });

  it('returns an empty state for a host without memberships', () => {
    const state = computeHostDesiredState({ ...baseInput, itemId: 'other' });

    expect(state).toMatchObject({ links: [], openings: [], entries: [], frr: null, policy: [] });
  });

  it('keeps static IPv6 routes in dynamic networks (OSPF routes IPv4 only)', () => {
    const state = computeHostDesiredState({
      ...baseInput,
      itemId: 'item-s',
      networks: [{ ...network, mode: 'dynamic', asn: 4200000000 }],
      subnets: [...baseInput.subnets, { id: 'v6', networkId: NET, memberId: 'g', cidr: 'fd77::/64', metric: 100 }],
    });

    expect(state.routes.map((route) => route.destination)).toEqual([
      '10.200.3.1/32',
      'fd12:3456:789a:1::/64',
      'fd12:3456:789a:1::1/128',
      'fd77::/64',
    ]);
  });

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

  it('adds peering links with restricted prefixes on both sides', () => {
    const peerGateway = member('pb', {
      networkId: NET_B,
      role: 'gateway',
      itemId: 'item-pb',
      ipv4Address: '10.201.0.1',
      publicKey: KEY_3,
    });
    const peering = {
      id: 'cccccccc-0000-4000-8000-000000000001',
      networkAId: NET,
      networkBId: NET_B,
      gatewayAMemberId: 'g',
      gatewayBMemberId: 'pb',
      prefixesA: ['10.30.0.0/24'],
      prefixesB: ['10.40.0.0/24'],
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
    };
    const state = computeHostDesiredState(input);
    const peeringLink = state.links.find((entry) => entry.peeringId === peering.id);

    expect(peeringLink?.wireguard?.allowedIps).toEqual(['10.201.0.1/32', '10.40.0.0/24']);
    expect(state.routes).toContainEqual({ destination: '10.40.0.0/24', interface: 'dic-pl000000', metric: 100 });
    expect(state.peeringPolicy).toEqual([
      {
        peeringId: peering.id,
        interface: 'dic-pl000000',
        allowedLocal: ['10.200.3.3/32', '10.30.0.0/24'],
        allowedRemote: ['10.201.0.1/32', '10.40.0.0/24'],
      },
    ]);

    // The other side (gateway of network B) sees prefixesA.
    const other = computeHostDesiredState({ ...input, itemId: 'item-pb' });

    expect(other.links[0].wireguard?.allowedIps).toEqual(['10.200.3.3/32', '10.30.0.0/24']);

    // Members of network A route the imported prefixes through their hub.
    const spoke = computeHostDesiredState({ ...input, itemId: 'item-s' });

    expect(spoke.routes).toContainEqual(
      expect.objectContaining({ destination: '10.40.0.0/24', interface: 'dic-a1000000' }),
    );

    // Revoked peerings are ignored.
    const revoked = computeHostDesiredState({ ...input, peerings: [{ ...peering, status: 'revoked' }] });

    expect(revoked.links.some((entry) => entry.peeringId)).toBe(false);
  });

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

  it('computes the external member configuration without overlapping AllowedIPs', () => {
    const config = computeExternalPeerConfig({
      memberId: 'x',
      networks: [network],
      members,
      links: [...links, link('a5', 'g', 'x', { endpointA: '203.0.113.30', endpointB: null, portA: 51822 })],
      subnets: baseInput.subnets,
    });

    expect(config?.addresses).toEqual(['10.200.3.4/32']);
    expect(config?.peers).toEqual([
      expect.objectContaining({
        memberId: 'h',
        endpoint: '203.0.113.10:51820',
        allowedIps: ['10.200.3.0/24', 'fd12:3456:789a:1::/64'],
      }),
      expect.objectContaining({
        memberId: 'g',
        endpoint: '203.0.113.30:51822',
        allowedIps: ['10.200.3.3/32', '10.30.0.0/24'],
      }),
    ]);
    expect(computeExternalPeerConfig({ ...baseInput, links, memberId: 'h' })).toBeNull();
  });

  describe('network uses', () => {
    const PORTS = [{ protocol: 'udp' as const, portFrom: 4789, portTo: 4789 }];
    const uses = [
      { networkId: network.id, moduleKey: 'container-manager', memberIds: ['h', 's', 'gone'], ports: PORTS },
      { networkId: 'other', moduleKey: 'x', memberIds: ['h'], ports: PORTS },
    ];
    const without = computeHostDesiredState({ ...baseInput, itemId: 'item-h' });

    it('opens the ports between the IPv4 addresses of the members on the links of the network', () => {
      const state = computeHostDesiredState({ ...baseInput, itemId: 'item-h', networkUses: uses });

      expect(state.uses).toEqual([
        {
          module: 'container-manager',
          members: expect.arrayContaining(['10.200.3.1/32']),
          ports: PORTS,
          interfaces: state.policy[0].interfaces,
          local: true,
          forwards: true,
        },
      ]);
      expect(state.uses[0].members).toHaveLength(2);
      // The rules of the customer stay what they are.
      expect(state.policy).toEqual(without.policy);
      expect(without.uses).toEqual([]);
    });

    it('leaves members out that neither take part nor forward', () => {
      const other = [{ ...uses[0], memberIds: ['h', 'g'] }];
      const spoke = computeHostDesiredState({ ...baseInput, itemId: 'item-s', networkUses: other });
      const hub = computeHostDesiredState({
        ...baseInput,
        itemId: 'item-h',
        networkUses: [{ ...other[0], memberIds: ['s', 'g'] }],
      });

      expect(spoke.uses).toEqual([]);
      expect(hub.uses).toEqual([expect.objectContaining({ local: false, forwards: true })]);
    });
  });
});
