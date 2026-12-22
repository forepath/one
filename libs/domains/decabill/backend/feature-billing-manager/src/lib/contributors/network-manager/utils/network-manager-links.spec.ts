import {
  BOND_HOST_LINK_JSON,
  IP_LINK_JSON,
  bondHostDetectOutput,
  detectOutput,
} from './__fixtures__/network-detect.fixtures';
import { NETWORK_DETECT_SCRIPT, interfaceKind, parseIpLinkJson } from './network-manager-detect.utils';
import { clearNetworkInterfaceOwners, registerNetworkInterfaceOwner } from './network-manager-interface-owners.utils';
import {
  buildBondList,
  buildInterfaceList,
  buildVlanList,
  collectStateEntries,
  parseNetworkHostState,
  type ManagedEntryRow,
} from './network-manager-overview.utils';
import { renderBondLine, renderNetworkStateFile, renderVlanLine } from './network-manager-scripts.utils';
import {
  isValidationError,
  normalizeBond,
  normalizeVlan,
  type NetworkBondSpec,
  type NetworkVlanSpec,
} from './network-manager-validation.utils';

const BOND: NetworkBondSpec = {
  name: 'bond1',
  mode: 'active-backup',
  members: ['dummy0', 'dummy1'],
  miimon: 100,
  primary: 'dummy0',
  lacpRate: null,
  xmitHashPolicy: null,
  mtu: null,
};

function error(result: { error: string } | { value: unknown }): string | null {
  return isValidationError(result) ? result.error : null;
}

describe('Network Manager bonds and VLANs', () => {
  describe('validation', () => {
    it('normalizes a bond with defaults (active-backup, miimon 100)', () => {
      expect(normalizeBond({ name: 'bond1', members: ['dummy0', ' dummy1 '] })).toEqual({
        value: { ...BOND, primary: null },
      });
      expect(
        normalizeBond({
          name: 'bond2',
          mode: '802.3ad',
          members: ['eth1', 'eth2'],
          miimon: '200',
          lacpRate: 'fast',
          xmitHashPolicy: 'layer3+4',
          mtu: 9000,
        }),
      ).toEqual({
        value: {
          name: 'bond2',
          mode: '802.3ad',
          members: ['eth1', 'eth2'],
          miimon: 200,
          primary: null,
          lacpRate: 'fast',
          xmitHashPolicy: 'layer3+4',
          mtu: 9000,
        },
      });
    });

    it('refuses unsafe names, empty / duplicate members and options of other modes', () => {
      expect(error(normalizeBond({ name: 'Bond;rm', members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'bond0.1', members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'a'.repeat(16), members: ['eth1'] }))).toMatch(/Bond names/);
      expect(error(normalizeBond({ name: 'bond1', members: [] }))).toMatch(/at least one member/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1', 'eth1'] }))).toMatch(/twice/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1 x'] }))).toBe('Invalid interface name');
      expect(error(normalizeBond({ name: 'bond1', members: ['bond1'] }))).toMatch(/own member/);
      expect(error(normalizeBond({ name: 'bond1', mode: 'fastest', members: ['eth1'] }))).toMatch(/mode must be/);
      expect(error(normalizeBond({ name: 'bond1', mode: '802.3ad', members: ['eth1'], primary: 'eth1' }))).toMatch(
        /primary member needs/,
      );
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], primary: 'eth2' }))).toMatch(/one of the members/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], lacpRate: 'fast' }))).toMatch(/802.3ad/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], xmitHashPolicy: 'layer2' }))).toMatch(
        /transmit hash policy needs/,
      );
      expect(
        error(normalizeBond({ name: 'bond1', mode: 'balance-xor', members: ['eth1'], xmitHashPolicy: 'l7' })),
      ).toMatch(/xmitHashPolicy/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], mtu: 100 }))).toMatch(/MTU/);
      expect(error(normalizeBond({ name: 'bond1', members: ['eth1'], miimon: -1 }))).toMatch(/miimon/);
    });

    it('normalizes a VLAN (default name <parent>.<id>) and refuses invalid ids and long names', () => {
      expect(normalizeVlan({ parent: 'eth0', vlanId: 100 })).toEqual({
        value: { name: 'eth0.100', parent: 'eth0', vlanId: 100, mtu: null },
      });
      expect(normalizeVlan({ parent: 'dic-0a1b2c3d', vlanId: 7, name: 'tenant7', mtu: 1400 })).toEqual({
        value: { name: 'tenant7', parent: 'dic-0a1b2c3d', vlanId: 7, mtu: 1400 },
      });
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 0 }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 4095 }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'eth0' }))).toMatch(/between 1 and 4094/);
      expect(error(normalizeVlan({ parent: 'dic-0a1b2c3d', vlanId: 4000 }))).toMatch(/longer than 15/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 5, name: 'x;y' }))).toMatch(/VLAN names/);
      expect(error(normalizeVlan({ parent: 'eth0', vlanId: 5, name: 'eth0' }))).toMatch(/VLAN names/);
      expect(error(normalizeVlan({ parent: 'lo', vlanId: 5 }))).toMatch(/Ethernet-type/);
    });
  });

  describe('detection', () => {
    afterEach(() => clearNetworkInterfaceOwners());

    it('collects the link details with one fast `ip -d link` call', () => {
      expect(NETWORK_DETECT_SCRIPT).toContain("echo @@link; ip -j -d link show 2> /dev/null || echo '[]'");
    });

    it('classifies a Hetzner single-NIC server as physical interfaces', () => {
      const state = parseNetworkHostState(detectOutput({ link: IP_LINK_JSON }));

      expect(state.interfaces.map((iface) => [iface.name, iface.kind])).toEqual([
        ['lo', 'loopback'],
        ['eth0', 'physical'],
        ['enp7s0', 'physical'],
      ]);
      // Older outputs without the section keep working (physical unless loopback).
      expect(parseNetworkHostState(detectOutput()).interfaces.map(interfaceKind)).toEqual([
        'loopback',
        'physical',
        'physical',
      ]);
    });

    it('parses bonds (mode, options, members), VLANs, dummies and tunnels', () => {
      const links = parseIpLinkJson(BOND_HOST_LINK_JSON);

      expect(links.find((link) => link.name === 'bond0')).toEqual({
        name: 'bond0',
        kind: 'bond',
        master: null,
        parent: null,
        vlanId: null,
        bond: { mode: '802.3ad', miimon: 100, primary: null, lacpRate: 'fast', xmitHashPolicy: 'layer3+4' },
      });
      expect(links.find((link) => link.name === 'eth0')).toMatchObject({ kind: 'physical', master: 'bond0' });
      expect(links.find((link) => link.name === 'bond0.100')).toMatchObject({
        kind: 'vlan',
        parent: 'bond0',
        vlanId: 100,
      });
      expect(links.find((link) => link.name === 'dummy0')?.kind).toBe('dummy');
      expect(links.find((link) => link.name === 'dic-0a1b2c3d')?.kind).toBe('gretap');
      expect(links.find((link) => link.name === 'dic-1111aaaa')?.kind).toBe('wireguard');
      expect(parseIpLinkJson('not json')).toEqual([]);
      expect(
        parseIpLinkJson(
          JSON.stringify([{ ifname: 'tap0', linkinfo: { info_kind: 'tun', info_data: { type: 'tap' } } }]),
        )[0].kind,
      ).toBe('tap');
    });

    it('lists a system bond carrying the default route read-only, with its members and VLAN', () => {
      registerNetworkInterfaceOwner('dic-', 'interconnect', 'Interconnect');

      const state = parseNetworkHostState(bondHostDetectOutput());
      const interfaces = buildInterfaceList(state, []);

      expect(state.primaryInterface).toBe('bond0');
      expect(interfaces.find((iface) => iface.name === 'bond0')).toMatchObject({
        kind: 'bond',
        origin: 'system',
        primary: true,
      });
      expect(interfaces.find((iface) => iface.name === 'eth1')).toMatchObject({ master: 'bond0', origin: 'system' });
      expect(interfaces.find((iface) => iface.name === 'bond0.100')).toMatchObject({
        kind: 'vlan',
        vlanId: 100,
        parent: 'bond0',
      });
      expect(interfaces.find((iface) => iface.name === 'dic-0a1b2c3d')).toMatchObject({
        kind: 'gretap',
        origin: 'system',
        owner: { module: 'interconnect', label: 'Interconnect' },
      });
      expect(buildBondList(state, [])).toEqual([
        {
          name: 'bond0',
          origin: 'system',
          entryId: null,
          mode: '802.3ad',
          members: ['eth0', 'eth1'],
          miimon: 100,
          primary: null,
          lacpRate: 'fast',
          xmitHashPolicy: 'layer3+4',
          mtu: 1500,
          status: 'present',
          state: 'UP',
        },
      ]);
      expect(buildVlanList(state, [])).toEqual([
        {
          name: 'bond0.100',
          origin: 'system',
          entryId: null,
          parent: 'bond0',
          vlanId: 100,
          mtu: 1500,
          status: 'present',
          state: 'UP',
        },
      ]);
    });

    it('marks Decabill bonds and VLANs, missing ones and VLANs waiting for their parent', () => {
      const state = parseNetworkHostState(bondHostDetectOutput());
      const entries: ManagedEntryRow[] = [
        { id: 'b1', kind: 'bond', spec: { ...BOND } },
        { id: 'v1', kind: 'vlan', spec: { name: 'dummy9.5', parent: 'dummy9', vlanId: 5, mtu: null } },
        { id: 'v2', kind: 'vlan', spec: { name: 'eth2.7', parent: 'eth2', vlanId: 7, mtu: null } },
        { id: 'v3', kind: 'vlan', spec: { name: 'bond0.100', parent: 'bond0', vlanId: 100, mtu: null } },
      ];

      expect(buildBondList(state, entries).find((bond) => bond.name === 'bond1')).toMatchObject({
        origin: 'decabill',
        entryId: 'b1',
        status: 'missing',
        members: ['dummy0', 'dummy1'],
      });

      const vlans = buildVlanList(state, entries);

      expect(vlans.find((vlan) => vlan.name === 'dummy9.5')).toMatchObject({ status: 'waiting_parent', entryId: 'v1' });
      expect(vlans.find((vlan) => vlan.name === 'eth2.7')).toMatchObject({ status: 'missing' });
      expect(vlans.find((vlan) => vlan.name === 'bond0.100')).toMatchObject({ origin: 'decabill', entryId: 'v3' });
      expect(buildInterfaceList(state, entries).find((iface) => iface.name === 'bond0.100')?.origin).toBe('decabill');
    });

    it('marks a VLAN whose parent turned Layer 3 (tunnel switched to WireGuard) as parent_unsupported', () => {
      const base = parseNetworkHostState(bondHostDetectOutput());
      const state = {
        ...base,
        interfaces: [...base.interfaces, { ...base.interfaces[0], name: 'dic-11111111', kind: 'wireguard' as const }],
      };
      const entries: ManagedEntryRow[] = [
        { id: 'v9', kind: 'vlan', spec: { name: 'ictag5', parent: 'dic-11111111', vlanId: 5, mtu: null } },
      ];

      expect(buildVlanList(state, entries).find((vlan) => vlan.name === 'ictag5')).toMatchObject({
        status: 'parent_unsupported',
        entryId: 'v9',
      });
    });
  });

  describe('network.conf', () => {
    it('renders bond and VLAN lines before addresses (mode defaults written out)', () => {
      expect(renderBondLine(BOND)).toBe('bond bond1 active-backup 100 dummy0 - - - dummy0,dummy1');
      expect(renderBondLine({ ...BOND, mode: '802.3ad', primary: null, mtu: 9000 })).toBe(
        'bond bond1 802.3ad 100 - slow layer2 9000 dummy0,dummy1',
      );
      expect(renderBondLine({ ...BOND, mode: 'balance-xor', primary: null, xmitHashPolicy: 'layer2+3' })).toBe(
        'bond bond1 balance-xor 100 - - layer2+3 - dummy0,dummy1',
      );

      const vlan: NetworkVlanSpec = { name: 'bond1.10', parent: 'bond1', vlanId: 10, mtu: 1400 };

      expect(renderVlanLine(vlan)).toBe('vlan bond1.10 bond1 10 1400');

      const entries: ManagedEntryRow[] = [
        { id: 'a', kind: 'address', spec: { interface: 'bond1.10', address: '10.10.0.1/24', family: 'ipv4' } },
        { id: 'v', kind: 'vlan', spec: { ...vlan } },
        { id: 'b', kind: 'bond', spec: { ...BOND } },
      ];

      expect(renderNetworkStateFile(collectStateEntries(entries)).split('\n')).toEqual([
        '# Managed by Decabill (Network Manager). Changes made here are overwritten.',
        'bond bond1 active-backup 100 dummy0 - - - dummy0,dummy1',
        'vlan bond1.10 bond1 10 1400',
        'addr bond1.10 10.10.0.1/24',
        '',
      ]);
    });
  });
});
