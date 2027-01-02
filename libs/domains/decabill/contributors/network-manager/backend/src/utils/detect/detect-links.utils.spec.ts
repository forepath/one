import { NETWORK_DETECT_SCRIPT } from '../../constants/network-detect.constants';
import { BOND_HOST_LINK_JSON, detectOutput, IP_ADDR_JSON, IP_LINK_JSON } from '../../testing/network-detect.testing';

import { interfaceKind, parseIpAddrJson, parseIpLinkJson } from './detect-links.utils';
import { parseNetworkHostState } from './host-state.utils';

describe('detection of interfaces', () => {
  it('parses interfaces with addresses and statistics', () => {
    const interfaces = parseIpAddrJson(IP_ADDR_JSON);

    expect(interfaces.map((iface) => iface.name)).toEqual(['lo', 'eth0', 'enp7s0']);
    expect(interfaces[0].loopback).toBe(true);
    expect(interfaces[1]).toMatchObject({ state: 'UP', mtu: 1500, rxBytes: 123456789, txPackets: 54321 });
    expect(interfaces[1].addresses[0]).toEqual({
      address: '203.0.113.10',
      prefixLength: 32,
      family: 'ipv4',
      scope: 'global',
      dynamic: true,
    });
    expect(parseIpAddrJson('not json')).toEqual([]);
  });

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
});
