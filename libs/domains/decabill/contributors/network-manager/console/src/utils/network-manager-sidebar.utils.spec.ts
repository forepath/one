import { NETWORK_LIST_LABELS } from '../labels/network-manager.labels';
import { LINKS_OVERVIEW, OVERVIEW, OWNED_OVERVIEW } from '../testing/network-manager.testing';

import { buildNetworkGroups, sameView, sortInterfaces } from './network-manager-sidebar.utils';

describe('list of the tab', () => {
  it('lists blocked and allowed addresses only while IDS / IPS is on', () => {
    const rows = (ips: typeof OVERVIEW.ips) =>
      buildNetworkGroups({ ...OVERVIEW, ips }, '', NETWORK_LIST_LABELS).find((group) => group.type === 'ips')?.rows ??
      [];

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
    const groups = buildNetworkGroups(OVERVIEW, '', NETWORK_LIST_LABELS);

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
    expect(buildNetworkGroups(null, '', NETWORK_LIST_LABELS)).toEqual([]);
  });

  it('searches across every group', () => {
    const groups = buildNetworkGroups(OVERVIEW, 'enp7', NETWORK_LIST_LABELS);

    expect(groups).toEqual([
      expect.objectContaining({ type: 'interfaces', rows: [expect.objectContaining({ title: 'enp7s0' })] }),
    ]);
    expect(
      buildNetworkGroups(
        { ...OVERVIEW, firewall: { ...OVERVIEW.firewall, active: null } },
        'no firewall',
        NETWORK_LIST_LABELS,
      )[0].rows[0].state?.tone,
    ).toBe('warning');
  });

  it('shows the owner of module interfaces as the row marker', () => {
    const interfaces = buildNetworkGroups(OWNED_OVERVIEW, '', NETWORK_LIST_LABELS).find(
      (group) => group.type === 'interfaces',
    );

    expect(interfaces?.rows.find((row) => row.title === 'dic-0a1b2c3d')?.marker?.label).toBe('Interconnect');
    expect(interfaces?.rows.find((row) => row.title === 'eth0')?.marker?.label).toBe(NETWORK_LIST_LABELS.primary);
  });

  it('lists the bonds and VLANs view first in the interfaces group and marks Decabill interfaces', () => {
    const interfaces = buildNetworkGroups(LINKS_OVERVIEW, '', NETWORK_LIST_LABELS).find(
      (group) => group.type === 'interfaces',
    );

    expect(interfaces?.rows[0]).toMatchObject({ ref: { type: 'links' }, count: 5 });
    expect(interfaces?.rows.find((row) => row.title === 'bond1')?.marker?.label).toBe('Decabill');
    expect(interfaces?.rows.find((row) => row.title === 'bond0')?.marker?.label).toBe('Primary');
    expect(interfaces?.rows.find((row) => row.title === 'eth2')?.marker).toBeNull();
  });

  it('compares views and sorts interfaces', () => {
    expect(sameView({ type: 'interface', id: 'eth0' }, { type: 'interface', id: 'eth0' })).toBe(true);
    expect(sameView({ type: 'interface', id: 'eth0' }, { type: 'interface', id: 'lo' })).toBe(false);
    expect(sortInterfaces(OVERVIEW.interfaces).map((iface) => iface.name)).toEqual(['eth0', 'enp7s0', 'lo']);
  });
});
