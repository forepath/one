import type { NetworkBondSpec, NetworkVlanSpec } from '../types/network-entries.types';
import type { ManagedEntryRow } from '../types/network-overview.types';

import { addressDeleteCommand, routeDeleteCommand } from './network-commands.utils';
import { collectStateEntries } from './network-entry-list.utils';
import { renderBondLine, renderNetworkStateFile, renderVlanLine } from './network-state-file.utils';

jest.mock('../constants/network-manager.constants', () => {
  const actual = jest.requireActual('../constants/network-manager.constants');
  const decabill = `${jest.requireActual('path').join(jest.requireActual('os').tmpdir(), `decabill-nm-spec-${process.pid}`)}/etc`;
  const host = `${decabill}/network`;

  return {
    ...actual,
    NETWORK_MANAGER_DECABILL_DIR: decabill,
    NETWORK_MANAGER_HOST_DIR: host,
    NETWORK_MANAGER_FIREWALL_FILE: `${host}/firewall.nft`,
    NETWORK_MANAGER_STATE_FILE: `${host}/network.conf`,
    NETWORK_MANAGER_PENDING_DIR: `${host}/pending`,
    NETWORK_MANAGER_CHANGE_LOCK: `${host}/change.lock`,
  };
});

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

describe('state file', () => {
  it('renders the state file', () => {
    expect(
      renderNetworkStateFile({
        addresses: [{ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' }],
        routes: [{ destination: '10.20.0.0/16', gateway: '10.0.0.1', interface: null, metric: null, family: 'ipv4' }],
        forwarding: { ipv4: true, ipv6: false },
        masquerades: [{ interface: 'eth0', source: '10.0.0.0/16', family: 'ipv4' }],
      }).split('\n'),
    ).toEqual([
      expect.stringContaining('Managed by Decabill'),
      'addr eth0 203.0.113.99/32',
      'route 10.20.0.0/16 10.0.0.1 - -',
      'forward ipv4',
      'masq ipv4 eth0 10.0.0.0/16',
      '',
    ]);
    expect(addressDeleteCommand({ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' })).toBe(
      'ip addr del 203.0.113.99/32 dev eth0 2> /dev/null || true',
    );
    expect(
      routeDeleteCommand({
        destination: '10.20.0.0/16',
        gateway: '10.0.0.1',
        interface: 'enp7s0',
        metric: 5,
        family: 'ipv4',
      }),
    ).toBe('ip route del 10.20.0.0/16 via 10.0.0.1 dev enp7s0 metric 5 2> /dev/null || true');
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
