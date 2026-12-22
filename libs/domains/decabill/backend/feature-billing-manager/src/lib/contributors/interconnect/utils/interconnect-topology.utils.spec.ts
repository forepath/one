import { HETZNER_PRIVATE_A, HETZNER_PRIVATE_B } from './__fixtures__/interconnect-detect.fixtures';
import {
  chooseUnderlay,
  computeDesiredLinks,
  diffLinks,
  externalMembersWithoutTransit,
  isPinActive,
  linkIsUnencrypted,
  linkMtu,
  linkPairKey,
  nextPskGeneration,
  resolveLinkTransport,
  rotatePskOnRebuild,
  type TopologyMember,
  underlayEndpointCandidates,
} from './interconnect-topology.utils';

const server = (id: string, role: TopologyMember['role'] = 'member'): TopologyMember => ({ id, kind: 'server', role });
const external = (id: string): TopologyMember => ({ id, kind: 'external', role: 'member' });
const keys = (members: TopologyMember[]) =>
  computeDesiredLinks(members).map((link) => `${link.memberAId}-${link.memberBId}`);

describe('interconnect-topology.utils', () => {
  describe('computeDesiredLinks', () => {
    it('builds a full mesh without hubs', () => {
      expect(keys([server('c'), server('a'), server('b', 'gateway')])).toEqual(['a-b', 'a-c', 'b-c']);
      expect(keys([server('a')])).toEqual([]);
    });

    it('builds hub and spoke when there is a hub', () => {
      expect(
        keys([server('h1', 'hub'), server('h2', 'hub'), server('g', 'gateway'), server('s1'), server('s2')]),
      ).toEqual(['g-h1', 'g-h2', 'h1-h2', 'h1-s1', 'h1-s2', 'h2-s1', 'h2-s2']);
    });

    it('links external members to hubs and gateways only and skips leaving members', () => {
      expect(keys([server('a'), server('g', 'gateway'), external('x')])).toEqual(['a-g', 'g-x']);
      expect(keys([server('a'), server('b'), external('x')])).toEqual(['a-b']);
      expect(keys([server('a'), { ...server('b'), status: 'leaving' }, server('c')])).toEqual(['a-c']);
      expect(externalMembersWithoutTransit([server('a'), external('x')])).toBe(true);
      expect(externalMembersWithoutTransit([server('a', 'hub'), external('x')])).toBe(false);
      expect(externalMembersWithoutTransit([server('a')])).toBe(false);
    });

    it('diffs existing links against the desired ones', () => {
      const existing = [
        { id: 'l1', memberAId: 'a', memberBId: 'b' },
        { id: 'l2', memberAId: 'a', memberBId: 'c' },
      ];
      const diff = diffLinks(existing, [
        { memberAId: 'a', memberBId: 'b' },
        { memberAId: 'b', memberBId: 'c' },
      ]);

      expect(diff.create).toEqual([{ memberAId: 'b', memberBId: 'c' }]);
      expect(diff.remove.map((link) => link.id)).toEqual(['l2']);
      expect(diff.keep.map((link) => link.id)).toEqual(['l1']);
      expect(linkPairKey('b', 'a')).toBe('a:b');
    });
  });

  describe('chooseUnderlay', () => {
    const a = { kind: 'server' as const, publicIpv4: '203.0.113.10', publicIpv6: '2001:db8:1::1' };
    const b = { kind: 'server' as const, publicIpv4: '203.0.113.20', publicIpv6: '2001:db8:2::1' };

    it('prefers a shared private network (Hetzner)', () => {
      expect(
        chooseUnderlay({ ...a, privateNetworks: HETZNER_PRIVATE_A }, { ...b, privateNetworks: HETZNER_PRIVATE_B }),
      ).toEqual({
        underlay: 'private',
        family: 'ipv4',
        endpointA: '10.0.0.2',
        endpointB: '10.0.0.3',
        interfaceA: 'enp7s0',
        interfaceB: 'enp7s0',
        underlayMtu: 1450,
      });
    });

    it('never picks an unconfirmed shared private subnet automatically (local VLANs, dummies); a pin still can', () => {
      const local = (address: string) => [{ address, cidr: '10.98.0.0/24', interface: 'bond1.10' }];

      expect(
        chooseUnderlay({ ...a, privateNetworks: local('10.98.0.1') }, { ...b, privateNetworks: local('10.98.0.2') }),
      ).toMatchObject({
        underlay: 'public',
        endpointA: '203.0.113.10',
      });
      expect(
        chooseUnderlay(
          { ...a, privateNetworks: local('10.98.0.1') },
          { ...b, privateNetworks: local('10.98.0.2') },
          { pins: { a: '10.98.0.1' } },
        ),
      ).toMatchObject({ underlay: 'private', endpointA: '10.98.0.1', endpointB: '10.98.0.2' });
    });

    it('falls back to public IPv4, then IPv6', () => {
      expect(
        chooseUnderlay(
          { ...a, privateNetworks: HETZNER_PRIVATE_A },
          { ...b, privateNetworks: [{ address: '10.1.0.3', cidr: '10.1.0.0/16', interface: 'ens10' }] },
        ),
      ).toMatchObject({ underlay: 'public', family: 'ipv4', endpointA: '203.0.113.10', endpointB: '203.0.113.20' });
      expect(chooseUnderlay({ ...a, publicIpv4: null }, b)).toMatchObject({
        family: 'ipv6',
        endpointA: '2001:db8:1::1',
      });
      expect(
        chooseUnderlay(
          { ...a, privateNetworks: HETZNER_PRIVATE_A },
          { ...b, privateNetworks: HETZNER_PRIVATE_B },
          {
            preferPrivate: false,
          },
        ),
      ).toMatchObject({ underlay: 'public' });
      expect(
        chooseUnderlay({ kind: 'server', publicIpv4: '203.0.113.1' }, { kind: 'server', publicIpv6: '2001:db8::1' }),
      ).toBeNull();
    });

    it('connects external members over the public underlay', () => {
      expect(chooseUnderlay({ kind: 'external', endpointHost: null }, a)).toMatchObject({
        underlay: 'public',
        family: 'ipv4',
        endpointA: null,
        endpointB: '203.0.113.10',
      });
      expect(chooseUnderlay(a, { kind: 'external', endpointHost: '2001:db8:9::9' })).toMatchObject({
        family: 'ipv6',
        endpointA: '2001:db8:1::1',
        endpointB: '2001:db8:9::9',
      });
      expect(chooseUnderlay({ kind: 'external' }, { kind: 'external' })).toBeNull();
      expect(chooseUnderlay({ kind: 'external' }, { kind: 'server' })).toBeNull();
    });
  });

  describe('endpoint pins', () => {
    const a = {
      kind: 'server' as const,
      publicIpv4: '203.0.113.10',
      publicIpv6: '2001:db8:1::1',
      privateNetworks: [
        ...HETZNER_PRIVATE_A,
        { address: '192.168.5.2', cidr: '192.168.5.0/24', interface: 'ens11' },
        { address: 'fd00:1::2', cidr: 'fd00:1::/64', interface: 'ens12' },
      ],
    };
    const b = {
      kind: 'server' as const,
      publicIpv4: '203.0.113.20',
      publicIpv6: '2001:db8:2::1',
      privateNetworks: [...HETZNER_PRIVATE_B, { address: '192.168.5.3', cidr: '192.168.5.0/24', interface: 'ens11' }],
    };

    it('lists the candidates of a server end (public first, private IPv4 before IPv6)', () => {
      expect(underlayEndpointCandidates(a).map((candidate) => [candidate.address, candidate.kind])).toEqual([
        ['203.0.113.10', 'public'],
        ['2001:db8:1::1', 'public'],
        ['10.0.0.2', 'private'],
        ['192.168.5.2', 'private'],
        ['fd00:1::2', 'private'],
      ]);
      expect(underlayEndpointCandidates(a)[2]).toEqual({
        address: '10.0.0.2',
        family: 'ipv4',
        kind: 'private',
        interface: 'enp7s0',
        cidr: '10.0.0.0/16',
        mtu: 1450,
      });
      expect(underlayEndpointCandidates({ kind: 'external', endpointHost: '198.51.100.1' })).toEqual([]);
      expect(isPinActive(a, '192.168.5.2')).toBe(true);
      expect(isPinActive(a, '192.168.9.9')).toBe(false);
      expect(isPinActive({ kind: 'external' }, '192.168.5.2')).toBe(false);
    });

    it('uses both private pins', () => {
      expect(chooseUnderlay(a, b, { pins: { a: '192.168.5.2', b: '192.168.5.3' } })).toEqual({
        underlay: 'private',
        family: 'ipv4',
        endpointA: '192.168.5.2',
        endpointB: '192.168.5.3',
        interfaceA: 'ens11',
        interfaceB: 'ens11',
        underlayMtu: null,
      });
    });

    it('uses a public pin and picks the public address of the same family on the other end', () => {
      expect(chooseUnderlay(a, b, { pins: { a: '2001:db8:1::1' } })).toMatchObject({
        underlay: 'public',
        family: 'ipv6',
        endpointA: '2001:db8:1::1',
        endpointB: '2001:db8:2::1',
      });
      expect(chooseUnderlay(a, b, { pins: { a: '203.0.113.10', b: '203.0.113.20' } })).toMatchObject({
        underlay: 'public',
        endpointA: '203.0.113.10',
        endpointB: '203.0.113.20',
      });
    });

    it('picks an address in the same private network for a single private pin', () => {
      expect(chooseUnderlay(a, b, { pins: { b: '192.168.5.3' } })).toMatchObject({
        underlay: 'private',
        endpointA: '192.168.5.2',
        endpointB: '192.168.5.3',
        interfaceA: 'ens11',
      });
      // b has no address in fd00:1::/64.
      expect(chooseUnderlay(a, b, { pins: { a: 'fd00:1::2' } })).toBeNull();
    });

    it('refuses pins of different families', () => {
      expect(chooseUnderlay(a, b, { pins: { a: '203.0.113.10', b: '2001:db8:2::1' } })).toBeNull();
      expect(
        chooseUnderlay(a, { kind: 'external', endpointHost: '2001:db8:9::9' }, { pins: { a: '10.0.0.2' } }),
      ).toBeNull();
    });

    it('keeps the external endpoint for a pinned server end', () => {
      expect(chooseUnderlay(a, { kind: 'external', endpointHost: null }, { pins: { a: '10.0.0.2' } })).toMatchObject({
        underlay: 'private',
        endpointA: '10.0.0.2',
        endpointB: null,
      });
    });

    it('falls back to the automatic choice for stale pins and reports them', () => {
      expect(chooseUnderlay(a, b, { pins: { a: '10.9.9.9' } })).toEqual({
        underlay: 'private',
        family: 'ipv4',
        endpointA: '10.0.0.2',
        endpointB: '10.0.0.3',
        interfaceA: 'enp7s0',
        interfaceB: 'enp7s0',
        underlayMtu: 1450,
        stalePins: ['a'],
      });
      expect(chooseUnderlay(a, b, { pins: { a: '10.9.9.9', b: '203.0.113.20' } })).toMatchObject({
        underlay: 'public',
        endpointA: '203.0.113.10',
        endpointB: '203.0.113.20',
        stalePins: ['a'],
      });
    });
  });

  describe('transport and MTU', () => {
    it('forces WireGuard for external members', () => {
      expect(resolveLinkTransport('vxlan', 'server', 'external')).toBe('wireguard');
      expect(resolveLinkTransport('vxlan', 'server', 'server')).toBe('vxlan');
      expect(resolveLinkTransport('wireguard', 'server', 'server', 'gre')).toBe('gre');
    });

    it('computes link MTUs from defaults, network MTU and underlay', () => {
      expect(linkMtu('wireguard')).toBe(1420);
      expect(linkMtu('gre')).toBe(1476);
      expect(linkMtu('gretap')).toBe(1462);
      expect(linkMtu('vxlan')).toBe(1450);
      expect(linkMtu('wireguard', { underlayMtu: 1450 })).toBe(1390);
      expect(linkMtu('wireguard', { underlayMtu: 1450, family: 'ipv6' })).toBe(1370);
      expect(linkMtu('vxlan', { networkMtu: 1300 })).toBe(1300);
      expect(linkMtu('vxlan', { underlayMtu: 1300 })).toBe(1280);
      expect(linkIsUnencrypted('gretap')).toBe(true);
      expect(linkIsUnencrypted('wireguard')).toBe(false);
    });
  });
  describe('pre-shared key rotation', () => {
    it('starts a generation above everything either end applied', () => {
      expect(nextPskGeneration({ pskGeneration: 2, pskAppliedA: 4, pskAppliedB: 1 })).toBe(5);
    });

    it('rotates on rebuild for server links with a key only', () => {
      const keyed = { pskEnabled: true, pskGeneration: 3, pskAppliedA: 3, pskAppliedB: 3 };

      expect(rotatePskOnRebuild(keyed, 'server', 'server')).toBe(true);
      expect(keyed.pskGeneration).toBe(4);

      const device = { pskEnabled: true, pskGeneration: 3, pskAppliedA: 3, pskAppliedB: 3 };

      expect(rotatePskOnRebuild(device, 'server', 'external')).toBe(false);
      expect(device.pskGeneration).toBe(3);

      const plain = { pskEnabled: false, pskGeneration: 0, pskAppliedA: 0, pskAppliedB: 0 };

      expect(rotatePskOnRebuild(plain, 'server', 'server')).toBe(false);
      expect(plain.pskGeneration).toBe(0);
    });
  });
});
