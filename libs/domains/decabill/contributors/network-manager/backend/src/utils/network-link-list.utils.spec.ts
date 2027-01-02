import { bondHostDetectOutput, findInterconnect } from '../testing/network-detect.testing';
import type { NetworkBondSpec } from '../types/network-entries.types';
import type { ManagedEntryRow } from '../types/network-overview.types';

import { parseNetworkHostState } from './detect/host-state.utils';
import { buildBondList, buildInterfaceList, buildVlanList } from './network-link-list.utils';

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

describe('list of interfaces', () => {
  it('lists a system bond carrying the default route read-only, with its members and VLAN', () => {
    const state = parseNetworkHostState(bondHostDetectOutput());
    const interfaces = buildInterfaceList(state, [], findInterconnect);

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
    expect(
      buildInterfaceList(state, entries, findInterconnect).find((iface) => iface.name === 'bond0.100')?.origin,
    ).toBe('decabill');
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
