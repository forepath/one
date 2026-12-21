import { OVERVIEW } from '../state/network-manager.test-fixtures';

import {
  buildEnablePortOptions,
  buildNetworkGroups,
  changeStatusTone,
  formatBytes,
  looksLikeAddress,
  looksLikePort,
  sameView,
  sortInterfaces,
  type NetworkListLabels,
} from './network-manager-tab.utils';

const LABELS: NetworkListLabels = {
  groups: {
    firewall: 'Firewall',
    interfaces: 'Interfaces',
    routes: 'Routes',
    forwarding: 'Forwarding / NAT',
    history: 'History',
  },
  views: {
    firewall: 'Firewall rules',
    ports: 'Listening ports',
    routes: 'Routing table',
    policy: 'Policy rules',
    forwarding: 'Forwarding and NAT',
    history: 'Recent changes',
  },
  active: 'Active',
  inactive: 'Inactive',
  noFirewall: 'No firewall active',
  primary: 'Primary',
  up: 'Up',
  down: 'Down',
  forwardingOn: 'Forwarding on',
  forwardingOff: 'Forwarding off',
  pendingRollback: 'Rollback pending',
};

describe('network-manager-tab.utils', () => {
  it('builds the grouped list with the primary interface first and loopback last', () => {
    const groups = buildNetworkGroups(OVERVIEW, '', LABELS);

    expect(groups.map((group) => group.type)).toEqual(['firewall', 'interfaces', 'routes', 'forwarding', 'history']);
    expect(groups[0].rows[0]).toMatchObject({
      title: 'Firewall rules',
      meta: 'ufw',
      count: 3,
      state: { tone: 'success' },
    });
    expect(groups[0].rows[1].count).toBe(4);
    expect(groups[1].rows.map((row) => row.title)).toEqual(['eth0', 'enp7s0', 'lo']);
    expect(groups[1].rows[0]).toMatchObject({
      meta: '203.0.113.10/32, 203.0.113.99/32',
      aside: 'Primary',
      count: null,
      state: { label: 'Up' },
    });
    expect(groups[1].rows[1].state).toEqual({ label: 'Down', tone: 'neutral' });
    expect(groups[1].rows[2].state).toBeNull();
    expect(buildNetworkGroups(null, '', LABELS)).toEqual([]);
  });

  it('searches across every group', () => {
    const groups = buildNetworkGroups(OVERVIEW, 'enp7', LABELS);

    expect(groups).toEqual([
      expect.objectContaining({ type: 'interfaces', total: 3, rows: [expect.objectContaining({ title: 'enp7s0' })] }),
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
});
