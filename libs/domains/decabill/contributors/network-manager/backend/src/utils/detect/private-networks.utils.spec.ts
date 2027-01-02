import type { DetectedInterface } from '@decabill/network-manager-api';

import { bindableAddresses, cidrContainsAddress, isPrivateAddress, networkOfAddress } from './private-networks.utils';

const iface = (name: string, kind: DetectedInterface['kind'], addresses: Array<[string, string]>): DetectedInterface =>
  ({
    name,
    kind,
    state: 'UP',
    mac: null,
    mtu: 1500,
    loopback: kind === 'loopback',
    addresses: addresses.map(([address, scope]) => ({
      address,
      prefixLength: address.includes(':') ? 64 : 24,
      family: address.includes(':') ? 'ipv6' : 'ipv4',
      scope,
      dynamic: false,
    })),
    rxBytes: null,
    txBytes: null,
    rxPackets: null,
    txPackets: null,
  }) as DetectedInterface;

describe('private networks', () => {
  it('computes networks and containment (IPv4, IPv6, CGNAT)', () => {
    expect(networkOfAddress('10.0.3.7', 16)).toBe('10.0.0.0/16');
    expect(networkOfAddress('2001:db8:1:2::5', 64)).toBe('2001:db8:1:2::/64');
    expect(cidrContainsAddress('100.64.0.0/10', '100.127.255.1')).toBe(true);
    expect(cidrContainsAddress('100.64.0.0/10', '100.128.0.1')).toBe(false);
    expect(isPrivateAddress('fd00::1')).toBe(true);
    expect(isPrivateAddress('172.32.0.1')).toBe(false);
  });

  it('lists global addresses of own interfaces, private first, without container plumbing', () => {
    const result = bindableAddresses(
      [
        iface('lo', 'loopback', [['127.0.0.1', 'host']]),
        iface('eth0', 'physical', [
          ['203.0.113.7', 'global'],
          ['2001:db8::7', 'global'],
          ['fe80::1', 'link'],
        ]),
        iface('ens10', 'physical', [['10.0.0.2', 'global']]),
        iface('bond0.42', 'vlan', [['192.168.42.2', 'global']]),
        iface('dic-0a1b2c3d', 'wireguard', [['10.200.0.1', 'global']]),
        iface('docker0', 'bridge', [['172.17.0.1', 'global']]),
        iface('br-1234', 'bridge', [['172.18.0.1', 'global']]),
        iface('veth9', 'veth', [['169.254.0.9', 'global']]),
      ],
      'eth0',
    );

    expect(result.map((entry) => [entry.address, entry.interface, entry.private, entry.primary])).toEqual([
      ['192.168.42.2', 'bond0.42', true, false],
      ['10.200.0.1', 'dic-0a1b2c3d', true, false],
      ['10.0.0.2', 'ens10', true, false],
      ['203.0.113.7', 'eth0', false, true],
      ['2001:db8::7', 'eth0', false, true],
    ]);
  });
});
