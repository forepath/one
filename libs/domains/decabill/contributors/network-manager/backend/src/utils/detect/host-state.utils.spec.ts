import { detectOutput, findInterconnect, RULE_ID } from '../../testing/network-detect.testing';

import { parseNetworkHostState, withProviderPrivateIp } from './host-state.utils';

describe('state of a host', () => {
  it('parses the whole detection output', () => {
    const state = parseNetworkHostState(detectOutput({ docker: 'yes', pending: `${RULE_ID}.rolledback` }));

    expect(state).toMatchObject({
      os: 'ubuntu 24.04 debian',
      toolingInstalled: true,
      activeBackend: 'ufw',
      defaultBackend: 'ufw',
      primaryInterface: 'eth0',
      dockerDetected: true,
      sshPorts: [22],
      forwarding: { ipv4: false, ipv6: false },
      networkStack: ['netplan', 'systemd-networkd', 'cloud-init'],
      nftTables: ['ip filter', 'ip6 filter'],
      rolledBackChangeIds: [RULE_ID],
    });
  });

  it('classifies the Hetzner private network (/32 on the interface, subnet from the route)', () => {
    const state = parseNetworkHostState(detectOutput());

    expect(state.privateNetworks).toEqual([
      {
        interface: 'enp7s0',
        cidr: '10.0.0.0/16',
        address: '10.0.0.2',
        family: 'ipv4',
        source: 'address',
        providerMatch: false,
      },
      {
        interface: 'enp7s0',
        cidr: '10.20.0.0/16',
        address: null,
        family: 'ipv4',
        source: 'route',
        providerMatch: false,
      },
    ]);
    expect(withProviderPrivateIp(state, '10.0.0.2').privateNetworks[0].providerMatch).toBe(true);
  });

  it('ignores the primary interface, public and link-local addresses, virtual and owned interfaces', () => {
    const iface = (name: string, local: string, prefixlen: number, family = 'inet') => ({
      ifname: name,
      flags: ['UP'],
      operstate: 'UP',
      addr_info: [{ family, local, prefixlen, scope: 'global' }],
    });
    const state = parseNetworkHostState(
      detectOutput({
        addr: JSON.stringify([
          iface('eth0', '10.1.0.5', 24),
          iface('docker0', '172.17.0.1', 16),
          iface('dic-0a1b2c3d', '10.200.0.1', 32),
          iface('eth1', '192.168.10.4', 24),
          iface('eth2', '198.51.100.20', 24),
          iface('eth3', 'fd12:3456:789a::4', 64, 'inet6'),
        ]),
        route4: JSON.stringify([{ dst: 'default', gateway: '10.1.0.1', dev: 'eth0' }]),
        route6: '[]',
      }),
      findInterconnect,
    );

    expect(state.privateNetworks.map((network) => [network.interface, network.cidr])).toEqual([
      ['eth1', '192.168.10.0/24'],
      ['eth3', 'fd12:3456:789a::/64'],
    ]);
    // The provider's private IP is included even on an interface that would be ignored.
    expect(
      withProviderPrivateIp(state, '172.17.0.1').privateNetworks.find((network) => network.providerMatch),
    ).toMatchObject({ interface: 'docker0', cidr: '172.17.0.0/16' });
  });
});
