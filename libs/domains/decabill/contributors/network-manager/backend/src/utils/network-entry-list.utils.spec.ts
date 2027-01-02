import { detectOutput, findInterconnect } from '../testing/network-detect.testing';
import type { ManagedEntryRow } from '../types/network-overview.types';

import { parseNetworkHostState } from './detect/host-state.utils';
import { buildForwardingOwners, buildMasqueradeList, collectStateEntries } from './network-entry-list.utils';
import { buildInterfaceList } from './network-link-list.utils';
import { buildRouteList } from './network-route-list.utils';

describe('lists of entries', () => {
  const IC = { module: 'interconnect', label: 'Interconnect' };

  it('marks managed and protected addresses and routes', () => {
    const state = parseNetworkHostState(detectOutput());
    const entries: ManagedEntryRow[] = [
      { id: 'a1', kind: 'address', spec: { interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' } },
      {
        id: 'r1',
        kind: 'route',
        spec: { destination: '10.20.0.0/16', gateway: '10.0.0.1', interface: null, metric: null, family: 'ipv4' },
      },
      { id: 'm1', kind: 'masquerade', spec: { interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' } },
      { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' } },
    ];
    const interfaces = buildInterfaceList(state, entries, findInterconnect);
    const eth0 = interfaces.find((iface) => iface.name === 'eth0');

    expect(eth0?.primary).toBe(true);
    expect(eth0?.addresses.map((address) => [address.address, address.managed, address.protected])).toEqual([
      ['203.0.113.10', false, true],
      ['203.0.113.99', true, false],
      ['2001:db8:1::1', false, true],
      ['fe80::9400:3ff:feaa:bbcc', false, false],
    ]);
    expect(interfaces.find((iface) => iface.name === 'enp7s0')?.addresses[0].protected).toBe(false);

    const routes = buildRouteList(state, entries, findInterconnect);

    expect(routes.find((route) => route.destination === '10.20.0.0/16')).toMatchObject({
      managed: true,
      entryId: 'r1',
    });
    expect(routes.filter((route) => route.managed)).toHaveLength(1);
    expect(buildMasqueradeList(entries)).toEqual([
      { id: 'm1', interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4', owner: null },
    ]);
    expect(collectStateEntries(entries)).toMatchObject({ forwarding: { ipv4: true, ipv6: false } });
  });

  it('marks module interfaces by prefix and owned entries', () => {
    const state = parseNetworkHostState(
      detectOutput({
        addr: JSON.stringify([
          { ifname: 'eth0', flags: ['UP'], operstate: 'UP', addr_info: [] },
          { ifname: 'dic-0a1b2c3d', flags: ['UP'], operstate: 'UNKNOWN', addr_info: [] },
        ]),
      }),
    );
    const entries: ManagedEntryRow[] = [
      { id: 'f1', kind: 'forwarding', spec: { family: 'ipv4' }, owner: IC },
      {
        id: 'm1',
        kind: 'masquerade',
        spec: { interface: 'eth0', source: '10.200.0.0/24', family: 'ipv4' },
        owner: IC,
      },
    ];

    expect(buildInterfaceList(state, entries, findInterconnect).map((iface) => [iface.name, iface.owner])).toEqual([
      ['eth0', null],
      ['dic-0a1b2c3d', IC],
    ]);
    expect(buildForwardingOwners(entries)).toEqual({ ipv4: IC, ipv6: null });
    expect(buildMasqueradeList(entries)[0].owner).toEqual(IC);
  });
});
