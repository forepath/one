import { INTERCONNECT_HOST_REF } from '../../constants/host/interconnect-desired-state.constants';
import {
  baseInput,
  NET,
  network,
  member,
  KEY_3,
  members,
  link,
  links,
  NET_B,
} from '../../testing/interconnect-desired-state.testing';
import { PEER_PUBLIC_KEY } from '../../testing/interconnect-detect.testing';
import { type HostDesiredStateInput } from '../../types/interconnect-desired-state.types';

import { computeHostDesiredState } from './interconnect-desired-state.utils';
import { computeExternalPeerConfig } from './interconnect-external-config.utils';
import { externalPrimaryServerId } from './interconnect-state-topology.utils';

describe('interconnect-desired-state.utils', () => {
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
      const config = computeExternalPeerConfig({ memberId: 'x', ...input });

      expect(config?.peers[0].allowedIps).toContain('10.30.0.0/24');
      expect(config?.peers[0].allowedIps).not.toContain('10.201.0.0/24');
    });

    it('sends the subnets of a linked gateway to that gateway, everything else to the primary hub', () => {
      const config = computeExternalPeerConfig({
        memberId: 'x',
        ...input,
        links: [link('c1', 'g', 'x', { endpointB: null }), ...links],
      });

      expect(config?.peers.map((peer) => [peer.memberId, peer.allowedIps])).toEqual([
        ['g', ['10.200.3.3/32', '10.30.0.0/24']],
        ['h', ['10.200.3.0/24', 'fd12:3456:789a:1::/64']],
      ]);
    });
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
});
