import { ipsModeLabels, ipsStatusStates } from '../network-presets.labels';
import { LINKS_OVERVIEW, OVERVIEW, OWNED_OVERVIEW } from '../state/network-manager.test-fixtures';

import {
  bondMemberCandidates,
  bondModeFields,
  defaultVlanName,
  looksLikeBondName,
  looksLikeVlanName,
  parseOptionalInt,
  vlanParentCandidates,
  buildEnablePortOptions,
  buildNetworkGroups,
  changeStatusTone,
  formatBytes,
  formatRuleInterfaces,
  looksLikeAddress,
  looksLikePort,
  sameView,
  sortInterfaces,
  type NetworkListLabels,
} from './network-manager-tab.utils';

const LABELS: NetworkListLabels = {
  groups: {
    firewall: 'Firewall',
    ips: 'IDS / IPS',
    interfaces: 'Interfaces',
    routes: 'Routes',
    forwarding: 'Forwarding / NAT',
    history: 'History',
  },
  views: {
    firewall: 'Firewall rules',
    ports: 'Listening ports',
    ips: 'Attack detection',
    'ips-blocked': 'Blocked addresses',
    'ips-allowlist': 'Allowed addresses',
    routes: 'Routing table',
    policy: 'Policy rules',
    forwarding: 'Forwarding and NAT',
    history: 'Recent changes',
    links: 'Bonds and VLANs',
  },
  active: 'Active',
  inactive: 'Inactive',
  noFirewall: 'No firewall active',
  primary: 'Primary',
  up: 'Up',
  down: 'Down',
  forwardingOn: 'Forwarding on',
  forwardingOff: 'Forwarding off',
  ipsModes: ipsModeLabels(),
  ipsStatuses: ipsStatusStates(),
  pendingRollback: 'Rollback pending',
  decabill: 'Decabill',
};

describe('network-manager-tab.utils', () => {
  it('lists blocked and allowed addresses only while IDS / IPS is on', () => {
    const rows = (ips: typeof OVERVIEW.ips) =>
      buildNetworkGroups({ ...OVERVIEW, ips }, '', LABELS).find((group) => group.type === 'ips')?.rows ?? [];

    expect(rows(undefined)).toEqual([expect.objectContaining({ ref: { type: 'ips' }, meta: 'Off' })]);
    expect(rows({ status: 'installing', mode: 'block' })[0].meta).toBe('Being set up');
    expect(rows({ status: 'active', mode: 'block' }).map((row) => row.ref.type)).toEqual([
      'ips',
      'ips-blocked',
      'ips-allowlist',
    ]);
    expect(rows({ status: 'active', mode: 'block' })[0]).toMatchObject({
      meta: 'Detect and block',
      state: { tone: 'success' },
    });
  });

  it('builds the grouped list with the primary interface first and loopback last', () => {
    const groups = buildNetworkGroups(OVERVIEW, '', LABELS);

    expect(groups.map((group) => group.type)).toEqual([
      'firewall',
      'ips',
      'interfaces',
      'routes',
      'forwarding',
      'history',
    ]);
    expect(groups[0].rows[0]).toMatchObject({
      title: 'Firewall rules',
      meta: 'ufw',
      count: 3,
      state: { tone: 'success' },
    });
    expect(groups[0].rows[1].count).toBe(4);
    expect(groups[2].rows.map((row) => row.title)).toEqual(['Bonds and VLANs', 'eth0', 'enp7s0', 'lo']);
    expect(groups[2].rows[0]).toMatchObject({ ref: { type: 'links' }, count: 0 });
    expect(groups[2].rows[1]).toMatchObject({
      meta: '203.0.113.10/32, 203.0.113.99/32',
      marker: { label: 'Primary', icon: 'star' },
      count: null,
      state: { label: 'Up' },
    });
    expect(groups[2].rows[2].state).toEqual({ label: 'Down', tone: 'neutral', icon: 'arrow-down' });
    expect(groups[2].rows[3].state).toBeNull();
    expect(buildNetworkGroups(null, '', LABELS)).toEqual([]);
  });

  it('searches across every group', () => {
    const groups = buildNetworkGroups(OVERVIEW, 'enp7', LABELS);

    expect(groups).toEqual([
      expect.objectContaining({ type: 'interfaces', rows: [expect.objectContaining({ title: 'enp7s0' })] }),
    ]);
    expect(
      buildNetworkGroups({ ...OVERVIEW, firewall: { ...OVERVIEW.firewall, active: null } }, 'no firewall', LABELS)[0]
        .rows[0].state?.tone,
    ).toBe('warning');
  });

  it('preselects public listening ports and locks the protected ones', () => {
    expect(buildEnablePortOptions(OVERVIEW)).toEqual([
      { port: 22, protocol: 'tcp', process: 'sshd', locked: true, checked: true },
      { port: 443, protocol: 'tcp', process: 'nginx', locked: false, checked: true },
      { port: 17443, protocol: 'tcp', process: null, locked: true, checked: true },
      { port: 51820, protocol: 'udp', process: null, locked: false, checked: true },
    ]);
  });

  it('formats and validates', () => {
    expect(formatBytes(1048576)).toBe('1.0 MiB');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(null)).toBe('-');
    expect(looksLikeAddress('10.0.0.0/8')).toBe(true);
    expect(looksLikeAddress('2001:db8::1')).toBe(true);
    expect(looksLikeAddress('example.com')).toBe(false);
    expect(looksLikePort('')).toBe(true);
    expect(looksLikePort('8000-8100')).toBe(true);
    expect(looksLikePort('90-80')).toBe(false);
    expect(looksLikePort('70000')).toBe(false);
    expect(changeStatusTone('rolled_back')).toBe('danger');
    expect(sameView({ type: 'interface', id: 'eth0' }, { type: 'interface', id: 'eth0' })).toBe(true);
    expect(sameView({ type: 'interface', id: 'eth0' }, { type: 'interface', id: 'lo' })).toBe(false);
    expect(sortInterfaces(OVERVIEW.interfaces).map((iface) => iface.name)).toEqual(['eth0', 'enp7s0', 'lo']);
  });

  it('shows the owner of module interfaces as the row marker and formats rule interfaces', () => {
    const interfaces = buildNetworkGroups(OWNED_OVERVIEW, '', LABELS).find((group) => group.type === 'interfaces');

    expect(interfaces?.rows.find((row) => row.title === 'dic-0a1b2c3d')?.marker?.label).toBe('Interconnect');
    expect(interfaces?.rows.find((row) => row.title === 'eth0')?.marker?.label).toBe(LABELS.primary);
    expect(formatRuleInterfaces({ chain: 'forward', inInterface: 'dic-*', outInterface: null }, 'Any')).toBe(
      'dic-* > Any',
    );
    expect(formatRuleInterfaces({ chain: 'input', inInterface: 'enp7s0', outInterface: null }, 'Any')).toBe('enp7s0');
    expect(formatRuleInterfaces({ chain: 'input', inInterface: null, outInterface: null }, 'Any')).toBe('Any');
  });

  describe('bonds and VLANs', () => {
    it('lists the bonds and VLANs view first in the interfaces group and marks Decabill interfaces', () => {
      const interfaces = buildNetworkGroups(LINKS_OVERVIEW, '', LABELS).find((group) => group.type === 'interfaces');

      expect(interfaces?.rows[0]).toMatchObject({ ref: { type: 'links' }, count: 5 });
      expect(interfaces?.rows.find((row) => row.title === 'bond1')?.marker?.label).toBe('Decabill');
      expect(interfaces?.rows.find((row) => row.title === 'bond0')?.marker?.label).toBe('Primary');
      expect(interfaces?.rows.find((row) => row.title === 'eth2')?.marker).toBeNull();
    });

    it('offers free physical / dummy members only (never the primary, enslaved, owned or tagged interfaces)', () => {
      expect(bondMemberCandidates(LINKS_OVERVIEW, null).map((iface) => iface.name)).toEqual(['eth2', 'dummy2']);
      expect(
        bondMemberCandidates(LINKS_OVERVIEW, { name: 'bond1', members: ['dummy0', 'dummy1'] }).map(
          (iface) => iface.name,
        ),
      ).toEqual(['eth2', 'dummy0', 'dummy1', 'dummy2']);
    });

    it('offers Ethernet-type VLAN parents incl. Layer-2 tunnels, never bond members or Layer-3 links', () => {
      expect(vlanParentCandidates(LINKS_OVERVIEW).map((iface) => iface.name)).toEqual([
        'bond0',
        'eth2',
        'dummy2',
        'bond1',
        'dic-0a1b2c3d',
      ]);
    });

    it('shows mode-dependent fields and validates names and numbers', () => {
      expect(bondModeFields('active-backup')).toEqual({ primary: true, lacpRate: false, xmitHashPolicy: false });
      expect(bondModeFields('802.3ad')).toEqual({ primary: false, lacpRate: true, xmitHashPolicy: true });
      expect(bondModeFields('balance-tlb')).toEqual({ primary: true, lacpRate: false, xmitHashPolicy: true });
      expect(bondModeFields('broadcast')).toEqual({ primary: false, lacpRate: false, xmitHashPolicy: false });
      expect(defaultVlanName('eth0', 100)).toBe('eth0.100');
      expect(defaultVlanName('dic-0a1b2c3d', 4000)).toBeNull();
      expect(defaultVlanName('', 5)).toBeNull();
      expect(looksLikeBondName('bond1')).toBe(true);
      expect(looksLikeBondName('Bond 1')).toBe(false);
      expect(looksLikeVlanName('eth0.100')).toBe(true);
      expect(looksLikeVlanName('a;b')).toBe(false);
      expect(parseOptionalInt('', 1, 10)).toBeUndefined();
      expect(parseOptionalInt('5', 1, 10)).toBe(5);
      expect(parseOptionalInt('11', 1, 10)).toBeNull();
      expect(parseOptionalInt('x', 1, 10)).toBeNull();
    });
  });
});
