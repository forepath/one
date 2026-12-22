/**
 * Realistic detection output of Interconnect hosts (shapes from wireguard-tools, iproute2, nftables and FRR):
 * a Hetzner Ubuntu gateway with a WireGuard link over the provider private network (enp7s0, 10.0.0.0/16), a VXLAN
 * link and dynamic routing, and an EL10 host where WireGuard links cannot be created (RHEL-84185).
 */

/** Valid WireGuard keys (base64 of 32 bytes). */
export const HOST_PUBLIC_KEY = 'xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=';
export const PEER_PUBLIC_KEY = 'HIgo9xNzJMWLKASShiTqIybxZ0U3wGLiUeJ1PKf8ykw=';
export const PRIVATE_KEY_LIKE = 'yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=';

export const WIREGUARD_LINK = 'dic-0a1b2c3d';
export const VXLAN_LINK = 'dic-4e5f6a7b';

/** `wg show all dump` as printed on the host after the key columns were blanked. */
export const WG_DUMP = [
  [WIREGUARD_LINK, '-', HOST_PUBLIC_KEY, '51820', 'off'].join('\t'),
  [
    WIREGUARD_LINK,
    PEER_PUBLIC_KEY,
    '-',
    '10.0.0.3:51821',
    '10.200.0.2/32,10.30.0.0/24',
    '1766400000',
    '123456',
    '654321',
    '25',
  ].join('\t'),
].join('\n');

/** Unfiltered dump (what `wg show all dump` prints: private and pre-shared key included). */
export const WG_DUMP_RAW = [
  [WIREGUARD_LINK, PRIVATE_KEY_LIKE, HOST_PUBLIC_KEY, '51820', 'off'].join('\t'),
  [
    WIREGUARD_LINK,
    PEER_PUBLIC_KEY,
    PRIVATE_KEY_LIKE,
    '10.0.0.3:51821',
    '10.200.0.2/32',
    '1766400000',
    '1',
    '2',
    '25',
  ].join('\t'),
  ['wg0', PRIVATE_KEY_LIKE, HOST_PUBLIC_KEY, '51900', 'off'].join('\t'),
].join('\n');

export const IP_LINK_WIREGUARD = JSON.stringify([
  {
    ifindex: 7,
    ifname: WIREGUARD_LINK,
    flags: ['POINTOPOINT', 'NOARP', 'UP', 'LOWER_UP'],
    mtu: 1390,
    qdisc: 'noqueue',
    operstate: 'UNKNOWN',
    group: 'default',
    link_type: 'none',
    linkinfo: { info_kind: 'wireguard' },
    stats64: { rx: { bytes: 123456, packets: 100 }, tx: { bytes: 654321, packets: 200 } },
  },
]);

export const IP_LINK_VXLAN = JSON.stringify([
  {
    ifindex: 8,
    ifname: VXLAN_LINK,
    flags: ['BROADCAST', 'MULTICAST', 'UP', 'LOWER_UP'],
    mtu: 1400,
    operstate: 'UNKNOWN',
    link_type: 'ether',
    address: '5a:1b:2c:3d:4e:5f',
    linkinfo: {
      info_kind: 'vxlan',
      info_data: { id: 4242, remote: '10.0.0.4', local: '10.0.0.2', port: 51830, ttl: 0, learning: true },
    },
    stats64: { rx: { bytes: 1000, packets: 10 }, tx: { bytes: 2000, packets: 20 } },
  },
]);

export const IP_LINK_GRE = JSON.stringify([
  {
    ifindex: 9,
    ifname: 'dic-99887766',
    flags: ['POINTOPOINT', 'NOARP'],
    mtu: 1476,
    operstate: 'DOWN',
    linkinfo: {
      info_kind: 'gre',
      info_data: { remote: '203.0.113.20', local: '203.0.113.10', ttl: 64, ikey: '0.0.0.42', okey: '0.0.0.42' },
    },
  },
]);

export const NFT_JSON = JSON.stringify({
  nftables: [
    { metainfo: { version: '1.0.9', release_name: 'Old Doc Yak #3', json_schema_version: 1 } },
    { table: { family: 'inet', name: 'decabill_ic', handle: 12 } },
    {
      chain: {
        family: 'inet',
        table: 'decabill_ic',
        name: 'input',
        handle: 1,
        type: 'filter',
        hook: 'input',
        prio: 10,
      },
    },
    { rule: { family: 'inet', table: 'decabill_ic', chain: 'input', handle: 3, expr: [] } },
    { rule: { family: 'inet', table: 'decabill_ic', chain: 'input', handle: 4, expr: [] } },
    { chain: { family: 'inet', table: 'decabill_ic', name: 'forward', handle: 2, type: 'filter', hook: 'forward' } },
    { rule: { family: 'inet', table: 'decabill_ic', chain: 'forward', handle: 5, expr: [] } },
  ],
});

export const OSPF_NEIGHBORS_JSON = JSON.stringify({
  neighbors: {
    '10.200.0.2': [
      {
        priority: 1,
        state: 'Full/-',
        nbrState: 'Full/-',
        address: '10.200.0.2',
        ifaceName: `${WIREGUARD_LINK}:10.200.0.1`,
      },
    ],
  },
});

export const BGP_SUMMARY_JSON = JSON.stringify({
  ipv4Unicast: {
    routerId: '10.200.0.1',
    as: 4200000000,
    peers: { '192.0.2.1': { remoteAs: 65001, state: 'Established', pfxRcd: 3, pfxSnt: 2 } },
  },
});

export const BFD_PEERS_JSON = JSON.stringify([{ multihop: false, peer: '192.0.2.1', id: 1, status: 'up' }]);

/** Hetzner Ubuntu gateway (private network, WireGuard + VXLAN, FRR managed by Decabill). */
export const HETZNER_GATEWAY_DETECT = [
  '@@tooling',
  'installed',
  'conf',
  '@@wg',
  'yes',
  '@@pubkey',
  HOST_PUBLIC_KEY,
  '@@probe',
  '@@wgdump',
  WG_DUMP,
  '@@links',
  IP_LINK_WIREGUARD,
  '',
  IP_LINK_VXLAN,
  '',
  '@@nft',
  NFT_JSON,
  '@@frr',
  'installed',
  'active',
  'managed',
  '@@ospf',
  OSPF_NEIGHBORS_JSON,
  '@@bgp',
  BGP_SUMMARY_JSON,
  '@@bfd',
  BFD_PEERS_JSON,
  '@@end',
].join('\n');

/** EL10 (Rocky / Alma 10): wireguard-tools installed, but creating a WireGuard link fails (RHEL-84185). */
export const EL10_WIREGUARD_UNAVAILABLE_DETECT = [
  '@@tooling',
  'installed',
  '@@wg',
  'yes',
  '@@pubkey',
  HOST_PUBLIC_KEY,
  '@@probe',
  'INTERCONNECT_WIREGUARD_UNAVAILABLE',
  '@@wgdump',
  '@@links',
  '@@nft',
  '@@frr',
  'missing',
  '@@ospf',
  '@@bgp',
  '@@bfd',
  '@@end',
].join('\n');

/** Host without the tooling (fresh server). */
export const NO_TOOLING_DETECT = [
  '@@tooling',
  'missing',
  '@@wg',
  'no',
  '@@pubkey',
  '@@probe',
  'INTERCONNECT_WIREGUARD_UNAVAILABLE',
  '@@wgdump',
  '@@links',
  '@@nft',
  '@@frr',
  'missing',
  '@@end',
].join('\n');

/**
 * Private networks of two Hetzner servers in the same provider network (enp7s0: /32 address, the network routed via
 * 10.0.0.1, MTU 1450): the input of the underlay choice.
 */
export const HETZNER_PRIVATE_A = [
  { address: '10.0.0.2', cidr: '10.0.0.0/16', interface: 'enp7s0', mtu: 1450, providerMatch: true },
];
export const HETZNER_PRIVATE_B = [
  { address: '10.0.0.3', cidr: '10.0.0.0/16', interface: 'enp7s0', mtu: 1450, providerMatch: true },
];
