import type { FindInterfaceOwner } from '../types/network-overview.types';

/** Realistic detection output of a Hetzner Ubuntu server with ufw active (shapes from iproute2 / ss / ufw). */
export const RULE_ID = '0b6f6c3e-8f3e-4a52-9f3a-0d6c1b2a3c4d';
export const CHANGE_ID = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';

export const IP_ADDR_JSON = JSON.stringify([
  {
    ifindex: 1,
    ifname: 'lo',
    flags: ['LOOPBACK', 'UP', 'LOWER_UP'],
    mtu: 65536,
    operstate: 'UNKNOWN',
    link_type: 'loopback',
    address: '00:00:00:00:00:00',
    addr_info: [
      { family: 'inet', local: '127.0.0.1', prefixlen: 8, scope: 'host', label: 'lo' },
      { family: 'inet6', local: '::1', prefixlen: 128, scope: 'host' },
    ],
    stats64: { rx: { bytes: 1000, packets: 10 }, tx: { bytes: 1000, packets: 10 } },
  },
  {
    ifindex: 2,
    ifname: 'eth0',
    flags: ['BROADCAST', 'MULTICAST', 'UP', 'LOWER_UP'],
    mtu: 1500,
    operstate: 'UP',
    link_type: 'ether',
    address: '96:00:03:aa:bb:cc',
    addr_info: [
      { family: 'inet', local: '203.0.113.10', prefixlen: 32, scope: 'global', dynamic: true, label: 'eth0' },
      { family: 'inet', local: '203.0.113.99', prefixlen: 32, scope: 'global', label: 'eth0' },
      { family: 'inet6', local: '2001:db8:1::1', prefixlen: 64, scope: 'global' },
      { family: 'inet6', local: 'fe80::9400:3ff:feaa:bbcc', prefixlen: 64, scope: 'link' },
    ],
    stats64: { rx: { bytes: 123456789, packets: 98765 }, tx: { bytes: 23456789, packets: 54321 } },
  },
  {
    ifindex: 3,
    ifname: 'enp7s0',
    flags: ['BROADCAST', 'MULTICAST', 'UP', 'LOWER_UP'],
    mtu: 1450,
    operstate: 'UP',
    address: '86:00:00:11:22:33',
    addr_info: [{ family: 'inet', local: '10.0.0.2', prefixlen: 32, scope: 'global', dynamic: true }],
    stats64: { rx: { bytes: 2048, packets: 20 }, tx: { bytes: 4096, packets: 40 } },
  },
]);

export const IP_ROUTE4_JSON = JSON.stringify([
  { dst: 'default', gateway: '172.31.1.1', dev: 'eth0', protocol: 'dhcp', metric: 100, flags: ['onlink'] },
  { dst: '10.0.0.0/16', gateway: '10.0.0.1', dev: 'enp7s0', protocol: 'dhcp', metric: 1003, flags: [] },
  { dst: '10.20.0.0/16', gateway: '10.0.0.1', dev: 'enp7s0', protocol: 'boot', flags: [] },
  { dst: '172.31.1.1', dev: 'eth0', protocol: 'dhcp', scope: 'link', metric: 100, flags: [] },
  { type: 'unreachable', dst: '192.0.2.0/24', flags: [] },
]);

export const IP_ROUTE6_JSON = JSON.stringify([
  { dst: '2001:db8:1::/64', dev: 'eth0', protocol: 'kernel', metric: 256, pref: 'medium', flags: [] },
  { dst: 'default', gateway: 'fe80::1', dev: 'eth0', protocol: 'static', metric: 1024, flags: [] },
]);

export const IP_RULE_JSON = JSON.stringify([
  { priority: 0, src: 'all', table: 'local' },
  { priority: 100, src: '10.0.0.0', srclen: 16, table: '200' },
  { priority: 32766, src: 'all', table: 'main' },
]);

export const SS_OUTPUT = [
  'udp   UNCONN 0      0       127.0.0.53%lo:53         0.0.0.0:*    users:(("systemd-resolve",pid=500,fd=13))',
  'udp   UNCONN 0      0             0.0.0.0:51820      0.0.0.0:*',
  'tcp   LISTEN 0      4096          0.0.0.0:22         0.0.0.0:*    users:(("sshd",pid=900,fd=3))',
  'tcp   LISTEN 0      4096             [::]:22            [::]:*    users:(("sshd",pid=900,fd=4))',
  'tcp   LISTEN 0      511           0.0.0.0:443        0.0.0.0:*    users:(("nginx",pid=1000,fd=6))',
  'tcp   LISTEN 0      511         127.0.0.1:5432       0.0.0.0:*    users:(("postgres",pid=1100,fd=7))',
  'tcp   LISTEN 0      511                 *:17443            *:*    users:(("node",pid=1200,fd=20))',
].join('\n');

export const UFW_VERBOSE = [
  'Status: active',
  'Logging: on (low)',
  'Default: deny (incoming), allow (outgoing), disabled (routed)',
  'New profiles: skip',
].join('\n');

export const UFW_NUMBERED = [
  'Status: active',
  '',
  '     To                         Action      From',
  '     --                         ------      ----',
  `[ 1] 22/tcp                     ALLOW IN    Anywhere                   # decabill:${RULE_ID} SSH`,
  '[ 2] 80,443/tcp                 ALLOW IN    Anywhere',
  '[ 3] 5432                       DENY IN     192.0.2.0/24',
  `[ 4] 22/tcp (v6)                ALLOW IN    Anywhere (v6)              # decabill:${RULE_ID} SSH`,
  '[ 5] 80,443/tcp (v6)            ALLOW IN    Anywhere (v6)',
].join('\n');

export const FIREWALLD_LIST_ALL = [
  'public (active)',
  '  target: default',
  '  icmp-block-inversion: no',
  '  interfaces: eth0',
  '  sources: ',
  '  services: cockpit dhcpv6-client ssh',
  '  ports: 443/tcp 51820/udp',
  '  protocols: ',
  '  forward: yes',
  '  masquerade: no',
  '  forward-ports: ',
  '  source-ports: ',
  '  icmp-blocks: ',
  '  rich rules: ',
  '\trule port port="8080" protocol="tcp" accept',
  '\trule family="ipv4" source address="192.0.2.0/24" drop',
].join('\n');

export function detectOutput(overrides: Partial<Record<string, string>> = {}): string {
  const sections: Record<string, string> = {
    os: 'ubuntu 24.04 debian',
    tooling: 'installed',
    addr: IP_ADDR_JSON,
    route4: IP_ROUTE4_JSON,
    route6: IP_ROUTE6_JSON,
    rule4: IP_RULE_JSON,
    rule6: '[]',
    listen: SS_OUTPUT,
    sshd: '22',
    forward: '0 0',
    stack: 'netplan\nsystemd-networkd\ncloud-init',
    fw: 'ufw installed active\nnftables installed inactive\niptables installed nf_tables',
    ufw: UFW_VERBOSE,
    ufwn: UFW_NUMBERED,
    firewalld: '',
    nft: '',
    nfttables: 'table ip filter\ntable ip6 filter',
    docker: 'no',
    pending: '',
    ...overrides,
  };

  return [...Object.entries(sections).flatMap(([name, content]) => [`@@${name}`, content]), '@@end', ''].join('\n');
}

/** `ip -j -d link show` of the Hetzner server above (single NIC plus the private network, no link kinds). */
export const IP_LINK_JSON = JSON.stringify([
  { ifindex: 1, ifname: 'lo', flags: ['LOOPBACK', 'UP', 'LOWER_UP'], mtu: 65536, link_type: 'loopback' },
  { ifindex: 2, ifname: 'eth0', flags: ['BROADCAST', 'MULTICAST', 'UP'], mtu: 1500, link_type: 'ether' },
  { ifindex: 3, ifname: 'enp7s0', flags: ['BROADCAST', 'MULTICAST', 'UP'], mtu: 1450, link_type: 'ether' },
]);

function addrRow(
  ifindex: number,
  ifname: string,
  extra: Record<string, unknown> = {},
  addresses: unknown[] = [],
): Record<string, unknown> {
  return {
    ifindex,
    ifname,
    flags: ['BROADCAST', 'MULTICAST', 'UP', 'LOWER_UP'],
    mtu: 1500,
    operstate: 'UP',
    link_type: 'ether',
    address: `02:00:00:00:00:${String(ifindex).padStart(2, '0')}`,
    addr_info: addresses,
    stats64: { rx: { bytes: 0, packets: 0 }, tx: { bytes: 0, packets: 0 } },
    ...extra,
  };
}

/**
 * Host with a system bond of two NICs carrying the default route (pre-configured by the provider), a system VLAN on
 * it, two free dummy NICs, a third free NIC, and two Interconnect links: a gretap (Layer 2) and a WireGuard (Layer 3)
 * tunnel.
 */
export const BOND_HOST_ADDR_JSON = JSON.stringify([
  {
    ifindex: 1,
    ifname: 'lo',
    flags: ['LOOPBACK', 'UP', 'LOWER_UP'],
    mtu: 65536,
    operstate: 'UNKNOWN',
    link_type: 'loopback',
    addr_info: [{ family: 'inet', local: '127.0.0.1', prefixlen: 8, scope: 'host' }],
  },
  addrRow(2, 'eth0', { master: 'bond0' }),
  addrRow(3, 'eth1', { master: 'bond0' }),
  addrRow(4, 'bond0', {}, [{ family: 'inet', local: '198.51.100.20', prefixlen: 24, scope: 'global' }]),
  addrRow(5, 'bond0.100', { link: 'bond0' }, [{ family: 'inet', local: '10.100.0.2', prefixlen: 24, scope: 'global' }]),
  addrRow(6, 'dummy0'),
  addrRow(7, 'dummy1'),
  addrRow(8, 'eth2'),
  addrRow(9, 'dic-0a1b2c3d', { mtu: 1462 }),
  addrRow(10, 'dic-1111aaaa', { mtu: 1420, link_type: 'none', flags: ['POINTOPOINT', 'NOARP', 'UP', 'LOWER_UP'] }),
]);

export const BOND_HOST_LINK_JSON = JSON.stringify([
  { ifindex: 1, ifname: 'lo', flags: ['LOOPBACK', 'UP', 'LOWER_UP'], link_type: 'loopback' },
  { ifindex: 2, ifname: 'eth0', master: 'bond0', link_type: 'ether', linkinfo: { info_slave_kind: 'bond' } },
  { ifindex: 3, ifname: 'eth1', master: 'bond0', link_type: 'ether', linkinfo: { info_slave_kind: 'bond' } },
  {
    ifindex: 4,
    ifname: 'bond0',
    link_type: 'ether',
    linkinfo: {
      info_kind: 'bond',
      info_data: { mode: '802.3ad', miimon: 100, xmit_hash_policy: 'layer3+4', ad_lacp_rate: 'fast' },
    },
  },
  {
    ifindex: 5,
    ifname: 'bond0.100',
    link: 'bond0',
    link_type: 'ether',
    linkinfo: { info_kind: 'vlan', info_data: { protocol: '802.1Q', id: 100, flags: ['REORDER_HDR'] } },
  },
  { ifindex: 6, ifname: 'dummy0', link_type: 'ether', linkinfo: { info_kind: 'dummy' } },
  { ifindex: 7, ifname: 'dummy1', link_type: 'ether', linkinfo: { info_kind: 'dummy' } },
  { ifindex: 8, ifname: 'eth2', link_type: 'ether' },
  { ifindex: 9, ifname: 'dic-0a1b2c3d', link_type: 'ether', linkinfo: { info_kind: 'gretap', info_data: {} } },
  { ifindex: 10, ifname: 'dic-1111aaaa', link_type: 'none', linkinfo: { info_kind: 'wireguard' } },
]);

export const BOND_HOST_ROUTE4_JSON = JSON.stringify([
  { dst: 'default', gateway: '198.51.100.1', dev: 'bond0', protocol: 'static', flags: [] },
  { dst: '198.51.100.0/24', dev: 'bond0', protocol: 'kernel', scope: 'link', prefsrc: '198.51.100.20', flags: [] },
]);

/** Detection output of the bond host (Debian, no firewall). */
export function bondHostDetectOutput(overrides: Partial<Record<string, string>> = {}): string {
  return detectOutput({
    os: 'debian 12 ',
    addr: BOND_HOST_ADDR_JSON,
    link: BOND_HOST_LINK_JSON,
    route4: BOND_HOST_ROUTE4_JSON,
    route6: '[]',
    fw: 'nftables installed inactive',
    ufw: '',
    ufwn: '',
    ...overrides,
  });
}

/** Interconnect owns the interfaces that start with `dic-`. */
export const findInterconnect: FindInterfaceOwner = (name) =>
  name.startsWith('dic-') ? { module: 'interconnect', label: 'Interconnect' } : null;
