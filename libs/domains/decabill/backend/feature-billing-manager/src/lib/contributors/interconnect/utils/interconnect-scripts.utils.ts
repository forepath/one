import { createHash } from 'crypto';

import { shellSingleQuote } from '../../../utils/scripts/env.utils';
import { buildHostPackageLockScript, buildHostPackageManagerScript } from '../../../utils/scripts/host-bootstrap.utils';
import {
  NETWORK_APPLY_LINKS_COMMAND,
  type NetworkChangeFile,
} from '../../network-manager/utils/network-manager-scripts.utils';
import {
  INTERCONNECT_APPLY_BIN,
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_DECABILL_DIR,
  INTERCONNECT_FRR_DIR,
  INTERCONNECT_FRR_FILE,
  INTERCONNECT_FRR_MANAGED_MARKER,
  INTERCONNECT_HOST_DIR,
  INTERCONNECT_INSTALL_LOG,
  INTERCONNECT_INSTALLED_PACKAGES_FILE,
  INTERCONNECT_INTERFACE_NAME_PATTERN,
  INTERCONNECT_MAX_METRIC,
  INTERCONNECT_MAX_MTU,
  INTERCONNECT_MIN_MTU,
  INTERCONNECT_NFT_TABLE,
  INTERCONNECT_NM_NETWORK_UNIT,
  INTERCONNECT_POLICY_FILE,
  INTERCONNECT_PRIVATE_KEY_FILE,
  INTERCONNECT_PSK_DIR,
  INTERCONNECT_RUN_DIR,
  INTERCONNECT_SECRETS_DIR,
  INTERCONNECT_SYSTEM_FRR_CONF,
  INTERCONNECT_SYSTEM_FRR_DAEMONS,
  INTERCONNECT_UNIT,
} from '../constants/interconnect.constants';

import type {
  HostDesiredState,
  HostFrrState,
  HostLinkState,
  HostNetworkUse,
  HostPolicyRule,
} from './interconnect-desired-state.utils';
import {
  cidrContains,
  cidrRange,
  isUuid,
  isValidationError,
  parseCidr,
  validateBgpPassword,
  validateEndpointHost,
  validateWireguardKey,
} from './interconnect-validation.utils';

/**
 * Host scripts of Interconnect (pure builders, exported for tests). Everything lives in /etc/decabill/interconnect
 * (root only), /usr/local/sbin/decabill-interconnect-apply and decabill-interconnect.service. Host changes go through
 * the Network Manager change pipeline (lock, commit-confirm, rollback): {@link buildInterconnectChangeFiles} gives the
 * files, {@link INTERCONNECT_APPLY_COMMAND} the apply / rollback command. Every value written is validated again here
 * (renderers throw on anything unexpected); files travel base64-encoded.
 */

export const INTERCONNECT_TOOLING_READY_MARKER = 'INTERCONNECT_TOOLING_READY';
export const INTERCONNECT_TOOLING_REMOVED_MARKER = 'INTERCONNECT_TOOLING_REMOVED';
export const INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER = 'INTERCONNECT_WIREGUARD_UNAVAILABLE';
/** `INTERCONNECT_PUBLIC_KEY <base64>` (the private key never leaves the host). */
export const INTERCONNECT_PUBLIC_KEY_MARKER = 'INTERCONNECT_PUBLIC_KEY';
export const INTERCONNECT_FRR_READY_MARKER = 'INTERCONNECT_FRR_READY';
export const INTERCONNECT_FRR_FOREIGN_MARKER = 'INTERCONNECT_FRR_FOREIGN';
export const INTERCONNECT_FRR_UNAVAILABLE_MARKER = 'INTERCONNECT_FRR_UNAVAILABLE';
/** `INTERCONNECT_LINK_FAILED <interface>` on stderr of the apply program. */
export const INTERCONNECT_LINK_FAILED_MARKER = 'INTERCONNECT_LINK_FAILED';

/** Interface name of the WireGuard probe (never matches the `dic-<8 hex>` pattern the apply program manages). */
const WIREGUARD_PROBE_INTERFACE = 'dic-probe0';
const WIREGUARD_PROBE_FILE = `${INTERCONNECT_RUN_DIR}/wireguard-probe`;
const BGP_NEIGHBOR_SECRET_SLOT = '@@DECABILL_BGP_PASSWORD_';

export function interconnectPskFile(interfaceName: string): string {
  assertInterfaceName(interfaceName);

  return `${INTERCONNECT_PSK_DIR}/${interfaceName}.key`;
}

export function interconnectBgpPasswordFile(peerId: string): string {
  return `${INTERCONNECT_SECRETS_DIR}/bgp-${bgpSecretId(peerId)}.pw`;
}

function bgpSecretId(peerId: string): string {
  if (!isUuid(peerId)) throw new Error('Invalid BGP peer id');

  return peerId.replace(/-/g, '');
}

// ---- interconnect.conf ----

function assertInterfaceName(name: string): void {
  if (!INTERCONNECT_INTERFACE_NAME_PATTERN.test(name)) throw new Error(`Invalid interface name ${name}`);
}

function assertInteger(value: number | null, min: number, max: number, label: string): number {
  if (value === null || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${label}`);
  }

  return value;
}

function assertAddress(value: string | null, label: string): string {
  const parsed = value ? parseCidr(value) : null;

  if (
    !parsed ||
    isValidationError(parsed) ||
    parsed.value.prefixLength !== (parsed.value.family === 'ipv4' ? 32 : 128)
  ) {
    throw new Error(`Invalid ${label}`);
  }

  return parsed.value.address;
}

function assertCidr(value: string, label: string, allowHostBits = false): string {
  const parsed = parseCidr(value, { allowHostBits });

  if (isValidationError(parsed)) throw new Error(`Invalid ${label}`);

  return parsed.value.cidr;
}

/** `addr:port`, `[v6]:port` or `host.name:port` (external members with a fixed endpoint). */
function assertEndpoint(value: string | null): string {
  if (value === null) return '-';

  const match = /^(?:\[([0-9a-f:.]+)\]|([^:[\]]+)):(\d{1,5})$/i.exec(value);

  if (!match) throw new Error('Invalid endpoint');

  const host = match[1] ?? match[2];
  const port = assertInteger(Number.parseInt(match[3], 10), 1, 65535, 'endpoint port');
  const parsed = validateEndpointHost(host);

  if (isValidationError(parsed) || !parsed.value) throw new Error('Invalid endpoint');

  return parsed.value.includes(':') ? `[${parsed.value}]:${port}` : `${parsed.value}:${port}`;
}

function linkLines(link: HostLinkState): string[] {
  assertInterfaceName(link.interfaceName);

  const iface = link.interfaceName;
  const mtu = assertInteger(link.mtu, INTERCONNECT_MIN_MTU, INTERCONNECT_MAX_MTU, 'MTU');

  switch (link.transport) {
    case 'wireguard': {
      if (!link.wireguard) throw new Error(`Link ${iface}: WireGuard peer missing`);

      const key = validateWireguardKey(link.wireguard.publicKey);

      if (isValidationError(key)) throw new Error(`Link ${iface}: invalid public key`);

      const allowed = link.wireguard.allowedIps.map((cidr) => assertCidr(cidr, 'allowed IP'));
      const port = link.listenPort === null ? '-' : String(assertInteger(link.listenPort, 1, 65535, 'listen port'));
      const keepalive = assertInteger(link.wireguard.keepalive, 0, 3600, 'keepalive');

      return [
        `wg ${iface} ${port} ${mtu}`,
        ...(link.pskEnabled ? [`psk ${iface} ${interconnectPskFile(iface)}`] : []),
        `peer ${iface} ${key.value} ${assertEndpoint(link.wireguard.endpoint)} ${allowed.length > 0 ? allowed.join(',') : '-'} ${keepalive}`,
      ];
    }

    case 'gre':

    case 'gretap': {
      const local = assertAddress(link.local, 'local endpoint');
      const remote = assertAddress(link.remote, 'remote endpoint');

      if (local.includes(':') !== remote.includes(':')) throw new Error(`Link ${iface}: mixed address families`);

      const key = link.greKey === null ? '-' : String(assertInteger(link.greKey, 1, 4_294_967_295, 'GRE key'));

      return [`${link.transport} ${iface} ${local} ${remote} ${key} ${mtu}`];
    }

    case 'vxlan': {
      const local = assertAddress(link.local, 'local endpoint');
      const remote = assertAddress(link.remote, 'remote endpoint');

      if (local.includes(':') !== remote.includes(':')) throw new Error(`Link ${iface}: mixed address families`);

      const vni = assertInteger(link.vni, 1, 16_777_215, 'VNI');
      const port = assertInteger(link.listenPort, 1, 65535, 'VXLAN port');

      return [`vxlan ${iface} ${vni} ${local} ${remote} ${port} ${mtu}`];
    }
  }
}

/**
 * interconnect.conf: one validated entry per line, read by the apply program:
 * `wg <if> <listenport|-> <mtu>`, `psk <if> <file>`, `peer <if> <pubkey> <endpoint|-> <allowedips,comma|-> <keepalive>`,
 * `gre|gretap <if> <local> <remote> <key|-> <mtu>`, `vxlan <if> <vni> <local> <remote> <port> <mtu>`,
 * `addr <if> <cidr>`, `route <dst> <if> <metric>`, `docker-forward` (Docker hosts: mesh traffic passes DOCKER-USER).
 */
export function renderInterconnectConf(
  state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes'> & { dockerForward?: boolean },
): string {
  const lines = ['# Managed by Decabill (Interconnect). Changes made here are overwritten.'];
  const interfaces = new Set<string>();

  for (const link of [...state.links].sort((a, b) => (a.interfaceName < b.interfaceName ? -1 : 1))) {
    if (interfaces.has(link.interfaceName)) throw new Error(`Duplicate interface ${link.interfaceName}`);

    interfaces.add(link.interfaceName);
    lines.push(...linkLines(link));
  }

  for (const address of state.addresses) {
    assertInterfaceName(address.interface);

    if (!interfaces.has(address.interface)) continue;

    lines.push(`addr ${address.interface} ${assertCidr(address.cidr, 'address', true)}`);
  }

  for (const route of state.routes) {
    assertInterfaceName(route.interface);

    if (!interfaces.has(route.interface)) continue;

    const destination = assertCidr(route.destination, 'route');

    if (cidrRange(destination)?.prefixLength === 0) throw new Error('The default route cannot be routed into the mesh');

    lines.push(
      `route ${destination} ${route.interface} ${assertInteger(route.metric, 1, INTERCONNECT_MAX_METRIC * 2, 'metric')}`,
    );
  }

  // Docker's FORWARD policy drops routed traffic: hubs / gateways on Docker hosts accept mesh traffic in DOCKER-USER.
  if (state.dockerForward && interfaces.size > 0) lines.push('docker-forward');

  return `${lines.join('\n')}\n`;
}

// ---- policy.nft ----

function nftSet(values: readonly string[]): string {
  return values.length === 1 ? values[0] : `{ ${values.join(', ')} }`;
}

function nftInterfaces(interfaces: readonly string[]): string {
  interfaces.forEach(assertInterfaceName);

  return nftSet(interfaces.map((name) => `"${name}"`));
}

function splitFamilies(cidrs: readonly string[]): { ipv4: string[]; ipv6: string[] } {
  const result = { ipv4: [] as string[], ipv6: [] as string[] };

  for (const cidr of cidrs) {
    const range = cidrRange(assertCidr(cidr, 'policy address', true));

    if (range) result[range.family].push(range.cidr);
  }

  return result;
}

function protocolMatch(rule: HostPolicyRule, family: 'ipv4' | 'ipv6' | null): string | null {
  const ports =
    rule.portFrom !== null
      ? rule.portTo !== null && rule.portTo !== rule.portFrom
        ? `${assertInteger(rule.portFrom, 1, 65535, 'port')}-${assertInteger(rule.portTo, 1, 65535, 'port')}`
        : `${assertInteger(rule.portFrom, 1, 65535, 'port')}`
      : null;

  switch (rule.protocol) {
    case 'tcp':
    case 'udp':
      return ports ? `${rule.protocol} dport ${ports}` : `meta l4proto ${rule.protocol}`;
    case 'icmp':
      return family === 'ipv4'
        ? 'meta l4proto icmp'
        : family === 'ipv6'
          ? 'meta l4proto ipv6-icmp'
          : 'meta l4proto { icmp, ipv6-icmp }';
    default:
      return null;
  }
}

function nftComment(comment: string): string {
  return /^[A-Za-z0-9 _.,:()/+-]{1,64}$/.test(comment) ? ` comment "${comment}"` : '';
}

/** One policy rule as nftables rules (split per address family: `ip` / `ip6` matches cannot mix). */
function policyRuleLines(match: string, rule: HostPolicyRule): string[] {
  const sources = rule.sources ? splitFamilies(rule.sources) : null;
  const destinations = rule.destinations ? splitFamilies(rule.destinations) : null;
  const verdict = `${rule.action}${nftComment(rule.comment)}`;

  if (!sources && !destinations) {
    return [[match, protocolMatch(rule, null), verdict].filter(Boolean).join(' ')];
  }

  const lines: string[] = [];

  for (const family of ['ipv4', 'ipv6'] as const) {
    const prefix = family === 'ipv4' ? 'ip' : 'ip6';
    const src = sources ? sources[family] : null;
    const dst = destinations ? destinations[family] : null;

    if ((src && src.length === 0) || (dst && dst.length === 0)) continue;

    lines.push(
      [
        match,
        src ? `${prefix} saddr ${nftSet(src)}` : null,
        dst ? `${prefix} daddr ${nftSet(dst)}` : null,
        protocolMatch(rule, family),
        verdict,
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  return lines;
}

function addressMatchLines(match: string, cidrs: readonly string[], direction: 'saddr' | 'daddr', verdict: string) {
  const families = splitFamilies(cidrs);

  return (['ipv4', 'ipv6'] as const)
    .filter((family) => families[family].length > 0)
    .map(
      (family) => `${match} ${family === 'ipv4' ? 'ip' : 'ip6'} ${direction} ${nftSet(families[family])} ${verdict}`,
    );
}

/**
 * Rules of what other add-ons run between members (e.g. a Docker swarm, whose data port is not authenticated and
 * listens on every address). They come before peerings and policies: open for the members of the use through the
 * interfaces of its network, then closed on every mesh interface (IPv4 and IPv6), whatever network it belongs to.
 * Hosts that forward pass on the traffic between the members and drop everything else to these ports of them.
 */
function networkUseLines(uses: readonly HostNetworkUse[]): { input: string[]; forward: string[] } {
  const input: string[] = [];
  const closed: string[] = [];
  const forward: string[] = [];
  const forwardClosed: string[] = [];

  for (const use of uses) {
    const iface = nftInterfaces(use.interfaces);
    const members = nftSet(splitFamilies(use.members).ipv4);
    const comment = nftComment(use.module);

    for (const port of use.ports) {
      const match = protocolMatch(
        { ...port, action: 'accept', sources: null, destinations: null, comment: '' },
        null,
      ) as string;

      if (use.local) {
        input.push(`iifname ${iface} ip saddr ${members} ${match} accept${comment}`);
        closed.push(`iifname "dic-*" ${match} drop${comment}`);
      }

      if (use.forwards) {
        forward.push(
          `iifname ${iface} oifname ${iface} ip saddr ${members} ip daddr ${members} ${match} accept${comment}`,
        );
        forwardClosed.push(`ip daddr ${members} ${match} drop${comment}`);
      }
    }
  }

  return { input: [...input, ...new Set(closed)], forward: [...forward, ...new Set(forwardClosed)] };
}

/**
 * policy.nft: `table inet decabill_ic` (replaced atomically). Only traffic on `dic-*` interfaces is filtered:
 * established traffic passes, ports other add-ons use are open between their members and closed for everybody else,
 * peering interfaces may only reach / be reached through their allowed prefixes, the networks of one host are isolated
 * from each other, then each network's ordered rules and its default policy (on forwarding hosts also for traffic
 * entering the mesh from the host's other interfaces, e.g. an announced LAN).
 * Null when the host has no links (the apply program deletes the table).
 */
export function renderInterconnectPolicy(
  state: Pick<HostDesiredState, 'policy' | 'peeringPolicy' | 'links'> & Partial<Pick<HostDesiredState, 'uses'>>,
): string | null {
  if (state.links.length === 0) return null;

  const { input, forward } = networkUseLines(state.uses ?? []);

  for (const peering of state.peeringPolicy) {
    const iface = nftInterfaces([peering.interface]);

    for (const line of addressMatchLines(`iifname ${iface}`, peering.allowedLocal, 'daddr', 'accept')) {
      input.push(line);
      forward.push(line);
    }

    input.push(`iifname ${iface} drop`);
    forward.push(`iifname ${iface} drop`);
    forward.push(...addressMatchLines(`oifname ${iface}`, peering.allowedRemote, 'daddr', 'accept'));
    forward.push(`oifname ${iface} drop`);
  }

  for (const network of state.policy) {
    if (network.interfaces.length === 0) continue;

    const iface = nftInterfaces(network.interfaces);

    // Networks of one host never reach each other.
    forward.push(`iifname ${iface} oifname "dic-*" oifname != ${iface} drop`);

    for (const rule of network.rules) {
      const lines = policyRuleLines(`iifname ${iface}`, rule);

      input.push(...lines);

      if (network.forwards) forward.push(...lines);
    }

    const verdict = network.defaultPolicy === 'allow' ? 'accept' : 'drop';

    input.push(`iifname ${iface} ${verdict}`);
    forward.push(`iifname ${iface} ${network.forwards ? verdict : 'drop'}`);

    // Gateways / hubs: traffic from the host's other interfaces (announced subnets) into the mesh passes the same
    // rules and default policy (replies of established connections are accepted above).
    if (network.forwards) {
      const entering = `iifname != "dic-*" oifname ${iface}`;

      for (const rule of network.rules) forward.push(...policyRuleLines(entering, rule));

      forward.push(`${entering} ${verdict}`);
    }
  }

  return [
    `table inet ${INTERCONNECT_NFT_TABLE} {}`,
    `delete table inet ${INTERCONNECT_NFT_TABLE}`,
    `table inet ${INTERCONNECT_NFT_TABLE} {`,
    '  chain input {',
    '    type filter hook input priority 10; policy accept;',
    '    iifname != "dic-*" accept',
    '    ct state established,related accept',
    ...input.map((line) => `    ${line}`),
    // Interfaces of no known network (left over until the next apply).
    '    iifname "dic-*" drop',
    '  }',
    '  chain forward {',
    '    type filter hook forward priority 10; policy accept;',
    '    iifname != "dic-*" oifname != "dic-*" accept',
    '    ct state established,related accept',
    ...forward.map((line) => `    ${line}`),
    '  }',
    '}',
    '',
  ].join('\n');
}

// ---- FRR ----

/**
 * frr.conf (dynamic mode): OSPF on the mesh links (point-to-point, optional BFD), the host's announced subnets
 * redistributed with their metric, BGP to the external neighbors of gateways with prefix lists that always reject the
 * default routes and the underlay, redundant gateways through equal announcements. BGP passwords are placeholders the
 * apply program fills from the host's secret files (never in this file). First line: {@link INTERCONNECT_FRR_MANAGED_MARKER}.
 */
export function renderFrrConfig(frr: HostFrrState, options: { hostname?: string } = {}): string {
  const routerId = assertAddress(frr.routerId, 'router id');

  if (routerId.includes(':')) throw new Error('The router id must be an IPv4 address');

  const area = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(frr.ospfArea) ? frr.ospfArea : null;

  if (!area) throw new Error('Invalid OSPF area');

  const reject = frr.rejectPrefixes.map((cidr) => assertCidr(cidr, 'prefix'));
  const announced = frr.announced.map((subnet) => ({
    cidr: assertCidr(subnet.cidr, 'announced subnet'),
    metric: assertInteger(subnet.metric, 0, INTERCONNECT_MAX_METRIC, 'metric'),
  }));
  const overlays = frr.overlays.map((cidr) => assertCidr(cidr, 'overlay'));
  const lines: string[] = [INTERCONNECT_FRR_MANAGED_MARKER, 'frr defaults traditional'];

  if (options.hostname && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(options.hostname)) {
    lines.push(`hostname ${options.hostname}`);
  }

  lines.push('log syslog informational', 'service integrated-vtysh-config', '!');

  // Prefix lists (IPv4 / IPv6): never the default routes or the underlay.
  for (const family of ['ip', 'ipv6'] as const) {
    const list = `DECABILL-IC-REJECT${family === 'ipv6' ? '-V6' : ''}`;
    const v6 = family === 'ipv6';
    const entries = reject.filter((cidr) => cidr.includes(':') === v6);
    let seq = 5;

    for (const cidr of entries) {
      lines.push(
        `${family} prefix-list ${list} seq ${seq} deny ${cidr}${cidr.endsWith('/0') ? '' : ` le ${v6 ? 128 : 32}`}`,
      );
      seq += 5;
    }

    lines.push(`${family} prefix-list ${list} seq ${seq} permit ${v6 ? '::/0' : '0.0.0.0/0'} le ${v6 ? 128 : 32}`);
  }

  announced.forEach((subnet, index) => {
    const family = subnet.cidr.includes(':') ? 'ipv6' : 'ip';

    lines.push(`${family} prefix-list DECABILL-IC-ANNOUNCE-${index + 1} seq 5 permit ${subnet.cidr}`);
  });

  // Towards BGP neighbors: only the overlays and the announced subnets, never a rejected prefix.
  for (const family of ['ip', 'ipv6'] as const) {
    const v6 = family === 'ipv6';
    const list = `DECABILL-IC-OUT${v6 ? '-V6' : ''}`;
    let seq = 5;

    for (const cidr of reject.filter((entry) => entry.includes(':') === v6)) {
      lines.push(
        `${family} prefix-list ${list} seq ${seq} deny ${cidr}${cidr.endsWith('/0') ? '' : ` le ${v6 ? 128 : 32}`}`,
      );
      seq += 5;
    }

    for (const cidr of overlays.filter((entry) => entry.includes(':') === v6)) {
      lines.push(`${family} prefix-list ${list} seq ${seq} permit ${cidr}`);
      seq += 5;
    }

    // Addresses of external devices are part of the overlay (sent as one range above).
    for (const subnet of announced.filter(
      (entry) => entry.cidr.includes(':') === v6 && !overlays.some((overlay) => cidrContains(overlay, entry.cidr)),
    )) {
      lines.push(`${family} prefix-list ${list} seq ${seq} permit ${subnet.cidr}`);
      seq += 5;
    }

    lines.push(`${family} prefix-list ${list} seq ${seq} deny ${v6 ? '::/0' : '0.0.0.0/0'} le ${v6 ? 128 : 32}`);
  }

  lines.push('!');
  // Redistribution into OSPF: only the announced subnets, each with its metric.
  announced.forEach((subnet, index) => {
    const family = subnet.cidr.includes(':') ? 'ipv6' : 'ip';

    lines.push(
      `route-map DECABILL-IC-ANNOUNCE permit ${(index + 1) * 10}`,
      ` match ${family} address prefix-list DECABILL-IC-ANNOUNCE-${index + 1}`,
      ` set metric ${subnet.metric}`,
      '!',
    );
  });
  lines.push(
    'route-map DECABILL-IC-ANNOUNCE deny 65535',
    '!',
    // Routes learned through OSPF / BGP are installed only when the REJECT list permits them.
    'route-map DECABILL-IC-IMPORT permit 10',
    ' match ip address prefix-list DECABILL-IC-REJECT',
    '!',
    'route-map DECABILL-IC-IMPORT-V6 permit 10',
    ' match ipv6 address prefix-list DECABILL-IC-REJECT-V6',
    '!',
    'ip protocol ospf route-map DECABILL-IC-IMPORT',
    'ip protocol bgp route-map DECABILL-IC-IMPORT',
    'ipv6 protocol bgp route-map DECABILL-IC-IMPORT-V6',
    '!',
  );

  for (const ospf of frr.ospfInterfaces) {
    assertInterfaceName(ospf.interface);
    lines.push(
      `interface ${ospf.interface}`,
      ` ip ospf area ${area}`,
      ' ip ospf network point-to-point',
      ` ip ospf cost ${assertInteger(ospf.cost, 1, 65535, 'OSPF cost')}`,
      ...(frr.bfd ? [' ip ospf bfd'] : []),
      'exit',
      '!',
    );
  }

  lines.push(
    'router ospf',
    ` ospf router-id ${routerId}`,
    ' passive-interface default',
    ...frr.ospfInterfaces.map((ospf) => ` no passive-interface ${ospf.interface}`),
    ...(announced.length > 0
      ? [
          ' redistribute kernel route-map DECABILL-IC-ANNOUNCE',
          ' redistribute connected route-map DECABILL-IC-ANNOUNCE',
        ]
      : []),
    ...(frr.bgpNeighbors.length > 0 ? [' redistribute bgp route-map DECABILL-IC-IMPORT'] : []),
    'exit',
    '!',
  );

  if (frr.bgpNeighbors.length > 0) {
    const asn = assertInteger(frr.asn, 1, 4_294_967_294, 'ASN');

    lines.push(`router bgp ${asn}`, ` bgp router-id ${routerId}`, ' no bgp default ipv4-unicast');

    for (const neighbor of frr.bgpNeighbors) {
      const address = assertAddress(neighbor.address, 'BGP neighbor');
      const peerAsn = assertInteger(neighbor.asn, 1, 4_294_967_294, 'peer ASN');

      lines.push(` neighbor ${address} remote-as ${peerAsn}`);

      if (/^[A-Za-z0-9 _.,:()/+-]{1,64}$/.test(neighbor.description)) {
        lines.push(` neighbor ${address} description ${neighbor.description}`);
      }

      if (neighbor.passwordSet) {
        lines.push(` neighbor ${address} password ${BGP_NEIGHBOR_SECRET_SLOT}${bgpSecretId(neighbor.id)}@@`);
      }

      if (neighbor.bfd) lines.push(` neighbor ${address} bfd`);
    }

    for (const family of ['ipv4', 'ipv6'] as const) {
      const neighbors = frr.bgpNeighbors.filter((neighbor) => neighbor.address.includes(':') === (family === 'ipv6'));

      if (neighbors.length === 0) continue;

      const suffix = family === 'ipv6' ? '-V6' : '';

      lines.push(` address-family ${family} unicast`);

      overlays
        .filter((cidr) => cidr.includes(':') === (family === 'ipv6'))
        .forEach((cidr) => lines.push(`  aggregate-address ${cidr} summary-only`));
      lines.push(`  redistribute ospf route-map DECABILL-IC-IMPORT${suffix}`);
      lines.push(`  redistribute connected route-map DECABILL-IC-IMPORT${suffix}`);
      lines.push(`  redistribute kernel route-map DECABILL-IC-IMPORT${suffix}`);

      for (const neighbor of neighbors) {
        const address = assertAddress(neighbor.address, 'BGP neighbor');

        lines.push(
          `  neighbor ${address} activate`,
          `  neighbor ${address} prefix-list DECABILL-IC-REJECT${suffix} in`,
          `  neighbor ${address} prefix-list DECABILL-IC-OUT${suffix} out`,
        );
      }

      lines.push(' exit-address-family');
    }

    lines.push('exit', '!');
  }

  lines.push('end');

  return `${lines.join('\n')}\n`;
}

// ---- change files ----

/** Secrets relayed once in a change (never stored by the backend). */
export interface InterconnectTransitSecrets {
  /** Pre-shared key per interface name (base64, 32 bytes). */
  psks?: Readonly<Record<string, string>>;
  /** BGP password per BGP peer id. */
  bgpPasswords?: Readonly<Record<string, string>>;
}

/**
 * Files of one host change (Network Manager `applyOwnedChange`): interconnect.conf, policy.nft and the FRR template
 * (deleted when not needed) plus the transit secrets of this change (pre-shared keys, BGP passwords; files of links
 * that are gone are removed by the apply program). Rolling back restores the previous files and re-applies.
 */
export function buildInterconnectChangeFiles(
  state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes' | 'policy' | 'peeringPolicy' | 'frr'> &
    Partial<Pick<HostDesiredState, 'uses' | 'dockerForward'>>,
  secrets: InterconnectTransitSecrets = {},
  options: { hostname?: string } = {},
): NetworkChangeFile[] {
  const files: NetworkChangeFile[] = [
    { path: INTERCONNECT_CONF_FILE, content: renderInterconnectConf(state), mode: '600' },
    { path: INTERCONNECT_POLICY_FILE, content: renderInterconnectPolicy(state), mode: '600' },
    { path: INTERCONNECT_FRR_FILE, content: state.frr ? renderFrrConfig(state.frr, options) : null, mode: '600' },
  ];
  const pskInterfaces = new Set(state.links.filter((link) => link.pskEnabled).map((link) => link.interfaceName));

  for (const [iface, psk] of Object.entries(secrets.psks ?? {})) {
    if (!pskInterfaces.has(iface)) continue;

    const key = validateWireguardKey(psk);

    if (isValidationError(key)) throw new Error(`Invalid pre-shared key for ${iface}`);

    files.push({ path: interconnectPskFile(iface), content: `${key.value}\n`, mode: '600' });
  }

  for (const [peerId, password] of Object.entries(secrets.bgpPasswords ?? {})) {
    const parsed = validateBgpPassword(password);

    if (isValidationError(parsed) || !parsed.value) throw new Error('Invalid BGP password');

    files.push({ path: interconnectBgpPasswordFile(peerId), content: `${parsed.value}\n`, mode: '600' });
  }

  return files;
}

/** Apply (and rollback, after the pipeline restored the files) command of a host change. */
export const INTERCONNECT_APPLY_COMMAND = INTERCONNECT_APPLY_BIN;

/** Files of the deactivation change: no links, no policy, no FRR (the apply program removes everything it owns). */
export function buildInterconnectTeardownFiles(): NetworkChangeFile[] {
  return buildInterconnectChangeFiles({
    links: [],
    addresses: [],
    routes: [],
    policy: [],
    peeringPolicy: [],
    frr: null,
  });
}

// ---- apply program ----

/**
 * decabill-interconnect-apply: idempotent. Loads the policy first (links never come up unfiltered), creates /
 * recreates `dic-*` links whose parameters changed (signature in /run), configures WireGuard through `wg set` (the
 * private key file never leaves the host), sets addresses and routes and removes everything on `dic-*` interfaces
 * that is no longer in the file (stale links, addresses, routes, pre-shared keys, the FRR configuration Decabill wrote).
 * Every line is validated again (interface pattern); values are passed as separate arguments.
 */
/**
 * Ubuntu (24.04+) confines `wg` with an AppArmor profile that only reads `/etc/wireguard/**`; its official hook for
 * site additions is `/etc/apparmor.d/local/wg`. Decabill adds one managed read rule for its own key directory there
 * and reloads the profile (idempotent; nothing happens on hosts without that profile).
 */
export const INTERCONNECT_WG_APPARMOR_LOCAL = '/etc/apparmor.d/local/wg';
export const INTERCONNECT_WG_APPARMOR_RULE = `${INTERCONNECT_DECABILL_DIR}/interconnect/** r,`;
const WG_APPARMOR_MARKER = '# Managed by Decabill (Interconnect): WireGuard key files';

export const INTERCONNECT_WG_APPARMOR_ENSURE = [
  `if [ -f /etc/apparmor.d/wg ] && command -v apparmor_parser > /dev/null 2>&1 && ! grep -qxF '${INTERCONNECT_WG_APPARMOR_RULE}' ${INTERCONNECT_WG_APPARMOR_LOCAL} 2> /dev/null; then`,
  '  mkdir -p /etc/apparmor.d/local',
  `  printf '%s\\n%s\\n' '${WG_APPARMOR_MARKER}' '${INTERCONNECT_WG_APPARMOR_RULE}' >> ${INTERCONNECT_WG_APPARMOR_LOCAL}`,
  '  apparmor_parser -r /etc/apparmor.d/wg > /dev/null 2>&1 || true',
  'fi',
].join('\n');

export const INTERCONNECT_WG_APPARMOR_REMOVE = [
  `if [ -f ${INTERCONNECT_WG_APPARMOR_LOCAL} ] && grep -qxF '${INTERCONNECT_WG_APPARMOR_RULE}' ${INTERCONNECT_WG_APPARMOR_LOCAL}; then`,
  `  grep -vxF -e '${INTERCONNECT_WG_APPARMOR_RULE}' -e '${WG_APPARMOR_MARKER}' ${INTERCONNECT_WG_APPARMOR_LOCAL} > ${INTERCONNECT_WG_APPARMOR_LOCAL}.tmp || true`,
  `  mv -f ${INTERCONNECT_WG_APPARMOR_LOCAL}.tmp ${INTERCONNECT_WG_APPARMOR_LOCAL}`,
  '  command -v apparmor_parser > /dev/null 2>&1 && apparmor_parser -r /etc/apparmor.d/wg > /dev/null 2>&1 || true',
  'fi',
].join('\n');

export const INTERCONNECT_APPLY_PROGRAM = `#!/bin/bash
# Managed by Decabill (Interconnect): applies ${INTERCONNECT_CONF_FILE}.
CONF=${INTERCONNECT_CONF_FILE}
KEY=${INTERCONNECT_PRIVATE_KEY_FILE}
POLICY=${INTERCONNECT_POLICY_FILE}
PSKDIR=${INTERCONNECT_PSK_DIR}
SECRETS=${INTERCONNECT_SECRETS_DIR}
FRR_T=${INTERCONNECT_FRR_FILE}
FRR_C=${INTERCONNECT_SYSTEM_FRR_CONF}
MARKER='${INTERCONNECT_FRR_MANAGED_MARKER}'
RUN=${INTERCONNECT_RUN_DIR}
STATUS=0
DOCKER=0
mkdir -p "$RUN" && chmod 700 "$RUN"
exec 7> "$RUN/apply.lock"
flock -w 120 7 || { echo "apply lock busy" >&2; exit 1; }
${INTERCONNECT_WG_APPARMOR_ENSURE}
declare -A WANT SIG MTU WGPORT PSK ADDRS
PEERS=()
ROUTES=""
valid_if() { [[ "$1" =~ ^dic-[0-9a-f]{8}$ ]]; }
# Behind provider NAT the public address is not on the host: tunnels then start from the address that reaches the peer.
local_ip() {
  local SRC=""
  if [ -z "$(ip -o addr show to "$1" 2> /dev/null)" ]; then
    SRC="$(ip -o route get "$2" 2> /dev/null | sed -n 's/.* src \\([0-9a-fA-F.:]*\\).*/\\1/p' | head -n 1)"
  fi
  printf '%s' "\${SRC:-$1}"
}
if [ -f "$CONF" ]; then
  while read -r kind a b c d e f; do
    case "$kind" in
      wg) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="wireguard"; WGPORT[$a]="$b"; MTU[$a]="$c" ;;
      psk) valid_if "$a" || continue; [ "$b" = "$PSKDIR/$a.key" ] && PSK[$a]="$b" ;;
      peer) valid_if "$a" || continue; PEERS+=("$a $b $c $d $e") ;;
      gre|gretap) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="$kind $b $c $d"; MTU[$a]="$e" ;;
      vxlan) valid_if "$a" || continue; WANT[$a]=1; SIG[$a]="vxlan $b $c $d $e"; MTU[$a]="$f" ;;
      addr) valid_if "$a" || continue; ADDRS[$a]="\${ADDRS[$a]} $b" ;;
      route) valid_if "$b" || continue; ROUTES="$ROUTES$a $b $c
" ;;
      docker-forward) DOCKER=1 ;;
    esac
  done < "$CONF"
fi
# 1. Policy before any link comes up.
if command -v nft > /dev/null 2>&1; then
  if [ \${#WANT[@]} -gt 0 ] && [ -s "$POLICY" ]; then
    nft -f "$POLICY" || STATUS=1
  else
    nft delete table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true
  fi
fi
# 2. Stale links.
for D in /sys/class/net/dic-*; do
  [ -e "$D" ] || continue
  IF="\${D##*/}"
  valid_if "$IF" || continue
  [ -n "\${WANT[$IF]}" ] && continue
  ip link del dev "$IF" 2> /dev/null || STATUS=1
  rm -f "$RUN/$IF.sig"
done
# 3. Links.
for IF in "\${!WANT[@]}"; do
  set -- \${SIG[$IF]}
  TYPE="$1"
  if [ -e "/sys/class/net/$IF" ] && [ "$(cat "$RUN/$IF.sig" 2> /dev/null)" != "\${SIG[$IF]}" ]; then
    ip link del dev "$IF" 2> /dev/null || true
  fi
  if [ ! -e "/sys/class/net/$IF" ]; then
    case "$TYPE" in
      wireguard) ip link add dev "$IF" type wireguard ;;
      gre|gretap)
        T="$TYPE"; case "$3" in *:*) T="ip6$TYPE" ;; esac
        if [ "$4" != "-" ]; then ip link add dev "$IF" type "$T" local "$(local_ip "$2" "$3")" remote "$3" ttl 64 key "$4"
        else ip link add dev "$IF" type "$T" local "$(local_ip "$2" "$3")" remote "$3" ttl 64; fi ;;
      vxlan) ip link add dev "$IF" type vxlan id "$2" local "$(local_ip "$3" "$4")" remote "$4" dstport "$5" ;;
      *) false ;;
    esac || { echo "${INTERCONNECT_LINK_FAILED_MARKER} $IF" >&2; STATUS=1; continue; }
  fi
  printf '%s' "\${SIG[$IF]}" > "$RUN/$IF.sig"
  if [ "$TYPE" = wireguard ]; then
    if [ "\${WGPORT[$IF]}" != "-" ]; then wg set "$IF" listen-port "\${WGPORT[$IF]}" private-key "$KEY" || STATUS=1
    else wg set "$IF" private-key "$KEY" || STATUS=1; fi
  fi
  ip link set dev "$IF" mtu "\${MTU[$IF]}" up || STATUS=1
done
# 4. WireGuard peers (one per link).
for P in "\${PEERS[@]}"; do
  set -- $P
  IF="$1"; PUB="$2"; EP="$3"; ALLOWED="$4"; KA="$5"
  [ -n "\${WANT[$IF]}" ] && [ -e "/sys/class/net/$IF" ] || continue
  for OLD in $(wg show "$IF" peers 2> /dev/null); do [ "$OLD" = "$PUB" ] || wg set "$IF" peer "$OLD" remove || STATUS=1; done
  ARGS=(peer "$PUB")
  [ "$EP" != "-" ] && ARGS+=(endpoint "$EP")
  if [ "$ALLOWED" != "-" ]; then ARGS+=(allowed-ips "$ALLOWED"); else ARGS+=(allowed-ips ""); fi
  if [ -n "\${PSK[$IF]}" ] && [ -f "\${PSK[$IF]}" ]; then ARGS+=(preshared-key "\${PSK[$IF]}"); else ARGS+=(preshared-key /dev/null); fi
  ARGS+=(persistent-keepalive "$KA")
  wg set "$IF" "\${ARGS[@]}" || STATUS=1
done
for F in "$PSKDIR"/*.key; do
  [ -e "$F" ] || continue
  B="\${F##*/}"; B="\${B%.key}"
  [ -n "\${PSK[$B]}" ] || rm -f "$F"
done
# 5. Addresses.
for IF in "\${!WANT[@]}"; do
  [ -e "/sys/class/net/$IF" ] || continue
  for A in \${ADDRS[$IF]}; do ip addr replace "$A" dev "$IF" || STATUS=1; done
  for A in $(ip -o addr show dev "$IF" scope global 2> /dev/null | awk '{print $4}'); do
    case " \${ADDRS[$IF]} " in *" $A "*) ;; *) ip addr del "$A" dev "$IF" 2> /dev/null || true ;; esac
  done
done
# 5a. Network Manager VLANs on Layer-2 links (gretap / VXLAN): they vanish when a link is (re)created and cannot be made
#     at boot before the link exists, so the Network Manager re-applies its bonds / VLANs now (idempotent, no lock).
${NETWORK_APPLY_LINKS_COMMAND}

# 5b. FRR (dynamic mode) before the static routes: switching back to static mode makes zebra withdraw its routes
#     first, so they can never take the static routes with them. Only a configuration Decabill wrote is replaced.
for F in "$SECRETS"/bgp-*.pw; do
  [ -e "$F" ] || continue
  B="\${F##*/bgp-}"; B="\${B%.pw}"
  grep -qF "${BGP_NEIGHBOR_SECRET_SLOT}$B@@" "$FRR_T" 2> /dev/null || rm -f "$F"
done
if [ -f "$FRR_T" ] || grep -qxF "$MARKER" "$FRR_C" 2> /dev/null; then
  if [ -f "$FRR_C" ] && ! grep -qxF "$MARKER" "$FRR_C" && grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' "$FRR_C"; then
    echo ${INTERCONNECT_FRR_FOREIGN_MARKER}
    STATUS=1
  elif [ -d "\${FRR_C%/*}" ] && command -v vtysh > /dev/null 2>&1; then
    TMP="$(mktemp "\${FRR_C%/*}/.decabill-frr.XXXXXX")"
    if [ -f "$FRR_T" ]; then
      awk -v dir="$SECRETS" '{
        if (match($0, /${BGP_NEIGHBOR_SECRET_SLOT}[0-9a-f]+@@/)) {
          id = substr($0, RSTART + ${BGP_NEIGHBOR_SECRET_SLOT.length}, RLENGTH - ${BGP_NEIGHBOR_SECRET_SLOT.length + 2})
          f = dir "/bgp-" id ".pw"; pw = ""
          if ((getline pw < f) > 0 && pw ~ /^[A-Za-z0-9!#%+,.\\/:=@^_~-]+$/) print substr($0, 1, RSTART - 1) pw
          close(f)
          next
        }
        print
      }' "$FRR_T" > "$TMP" || STATUS=1
    else
      printf '%s\\nfrr defaults traditional\\n' "$MARKER" > "$TMP"
    fi
    chown frr:frr "$TMP" 2> /dev/null || true
    chmod 640 "$TMP"
    mv -f "$TMP" "$FRR_C"
    # Stop + start instead of reload / restart: on Ubuntu the reload job gets canceled and a restart then hangs until
    # the unit's 2 min stop timeout (longer than a change may run). Without a Decabill configuration FRR is disabled.
    timeout 60 systemctl stop frr 2> /dev/null || true
    if [ -f "$FRR_T" ]; then
      systemctl enable frr > /dev/null 2>&1 || true
      timeout 60 systemctl start frr 2> /dev/null || STATUS=1
    else
      systemctl disable frr > /dev/null 2>&1 || true
    fi
  fi
fi
# 6. Routes (only static routes on dic-* interfaces are removed; kernel and FRR routes stay).
KEEP=" "
while read -r DST IF METRIC; do
  [ -n "$DST" ] && [ -e "/sys/class/net/$IF" ] || continue
  ip route replace "$DST" dev "$IF" metric "$METRIC" || STATUS=1
  KEEP="$KEEP$DST|$IF|$METRIC "
done <<< "$ROUTES"
for FAM in -4 -6; do
  ip $FAM route show proto boot 2> /dev/null | while read -r LINE; do
    DST="\${LINE%% *}"
    IF="$(printf '%s\\n' "$LINE" | sed -n 's/.* dev \\([^ ]*\\).*/\\1/p')"
    METRIC="$(printf '%s\\n' "$LINE" | sed -n 's/.* metric \\([0-9]*\\).*/\\1/p')"
    valid_if "$IF" || continue
    case "$DST" in */*) ;; *) if [ "$FAM" = -4 ]; then DST="$DST/32"; else DST="$DST/128"; fi ;; esac
    case "$KEEP" in *" $DST|$IF|\${METRIC:-0} "*) ;; *) ip $FAM route del "$DST" dev "$IF" \${METRIC:+metric $METRIC} 2> /dev/null || true ;; esac
  done
done
# 7. Docker hosts: DOCKER-USER (only when the chain exists) accepts traffic of dic-* links; removed without links.
for IPT in iptables ip6tables; do
  command -v "$IPT" > /dev/null 2>&1 || continue
  "$IPT" -w -n -L DOCKER-USER > /dev/null 2>&1 || continue
  for DIR in -i -o; do
    if [ "$DOCKER" = 1 ] && [ \${#WANT[@]} -gt 0 ]; then
      "$IPT" -w -C DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null || "$IPT" -w -I DOCKER-USER "$DIR" dic-+ -j ACCEPT || STATUS=1
    else
      N=0
      while [ $N -lt 16 ] && "$IPT" -w -D DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null; do N=$((N + 1)); done
    fi
  done
done
exit $STATUS
`;

/**
 * SHA-256 of the apply program as the install writes it. Detection compares it with the program on the host: an older
 * program counts as "tooling not installed", so the (idempotent, key-keeping) install updates it automatically.
 */
export const INTERCONNECT_APPLY_PROGRAM_SHA256 = createHash('sha256')
  .update(INTERCONNECT_APPLY_PROGRAM, 'utf-8')
  .digest('hex');

export const INTERCONNECT_SERVICE_UNIT = `[Unit]
Description=Decabill interconnect (mesh links, addresses, routes, policy)
Wants=network-online.target
After=network-online.target ${INTERCONNECT_NM_NETWORK_UNIT}

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=${INTERCONNECT_APPLY_BIN}

[Install]
WantedBy=multi-user.target
`;

function writeFileCommand(path: string, content: string, mode = '600'): string {
  const encoded = Buffer.from(content, 'utf-8').toString('base64');

  return `printf '%s' ${shellSingleQuote(encoded)} | base64 -d > ${path}.tmp && chmod ${mode} ${path}.tmp && mv -f ${path}.tmp ${path}`;
}

/**
 * WireGuard probe (EL10, RHEL-84185): creating a WireGuard link fails on kernels without a working module. The result
 * is cached in /run (gone after a reboot, e.g. after a kernel update). Prints
 * {@link INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER} when WireGuard cannot be used.
 */
export function buildWireguardProbeScript(options: { force?: boolean } = {}): string {
  return [
    `mkdir -p ${INTERCONNECT_RUN_DIR} && chmod 700 ${INTERCONNECT_RUN_DIR}`,
    ...(options.force ? [`rm -f ${WIREGUARD_PROBE_FILE}`] : []),
    `if [ ! -f ${WIREGUARD_PROBE_FILE} ]; then`,
    '  modprobe wireguard > /dev/null 2>&1 || true',
    `  if command -v wg > /dev/null 2>&1 && ip link add dev ${WIREGUARD_PROBE_INTERFACE} type wireguard > /dev/null 2>&1; then`,
    `    ip link del dev ${WIREGUARD_PROBE_INTERFACE} > /dev/null 2>&1 || true`,
    `    echo ok > ${WIREGUARD_PROBE_FILE}`,
    '  else',
    `    ip link del dev ${WIREGUARD_PROBE_INTERFACE} > /dev/null 2>&1 || true`,
    `    echo unavailable > ${WIREGUARD_PROBE_FILE}`,
    '  fi',
    'fi',
    `if [ "$(cat ${WIREGUARD_PROBE_FILE} 2> /dev/null)" != ok ]; then echo ${INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER}; fi`,
  ].join('\n');
}

/**
 * Installs the tooling (idempotent): wireguard-tools, iproute and nftables (a missing WireGuard package is no failure:
 * GRE / VXLAN still work, the probe reports it), the apply program and the unit; generates the host key pair once
 * (`wg genkey`, 600) and prints the public key. Waits for cloud-init, holds the host package lock. Prints
 * {@link INTERCONNECT_PUBLIC_KEY_MARKER}, {@link INTERCONNECT_WIREGUARD_UNAVAILABLE_MARKER} (if so) and
 * {@link INTERCONNECT_TOOLING_READY_MARKER}.
 */
export function buildInterconnectInstallScript(): string {
  return [
    'set -e',
    'if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    `mkdir -p ${INTERCONNECT_PSK_DIR} ${INTERCONNECT_SECRETS_DIR} ${INTERCONNECT_FRR_DIR}`,
    `chmod 700 ${INTERCONNECT_DECABILL_DIR} ${INTERCONNECT_HOST_DIR} ${INTERCONNECT_PSK_DIR} ${INTERCONNECT_SECRETS_DIR} ${INTERCONNECT_FRR_DIR}`,
    `touch ${INTERCONNECT_INSTALLED_PACKAGES_FILE} && chmod 600 ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    'NEW_PKGS=""',
    'need() { command -v "$1" > /dev/null 2>&1 || NEW_PKGS="$NEW_PKGS $2"; }',
    'if [ $HOST_PKG = apt ]; then need nft nftables; need ip iproute2; else need nft nftables; need ip iproute; fi',
    'NEW_PKGS="$(echo $NEW_PKGS | tr " " "\\n" | sort -u | tr "\\n" " ")"',
    'if [ -n "${NEW_PKGS// /}" ] || ! command -v wg > /dev/null 2>&1; then pkg_update; fi',
    'if [ -n "${NEW_PKGS// /}" ]; then',
    '  log "Installing:$NEW_PKGS"',
    '  pkg_install $NEW_PKGS',
    `  for p in $NEW_PKGS; do grep -qx "$p" ${INTERCONNECT_INSTALLED_PACKAGES_FILE} || echo "$p" >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}; done`,
    'fi',
    'if ! command -v wg > /dev/null 2>&1; then',
    '  if pkg_install wireguard-tools; then',
    `    grep -qx wireguard-tools ${INTERCONNECT_INSTALLED_PACKAGES_FILE} || echo wireguard-tools >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    '  else',
    '    log "wireguard-tools is not available on this system"',
    '  fi',
    'fi',
    `if command -v wg > /dev/null 2>&1 && [ ! -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then`,
    `  ( umask 077; wg genkey > ${INTERCONNECT_PRIVATE_KEY_FILE}.tmp && mv -f ${INTERCONNECT_PRIVATE_KEY_FILE}.tmp ${INTERCONNECT_PRIVATE_KEY_FILE} )`,
    'fi',
    `[ -f ${INTERCONNECT_PRIVATE_KEY_FILE} ] && chmod 600 ${INTERCONNECT_PRIVATE_KEY_FILE}`,
    INTERCONNECT_WG_APPARMOR_ENSURE,
    writeFileCommand(INTERCONNECT_APPLY_BIN, INTERCONNECT_APPLY_PROGRAM, '700'),
    writeFileCommand(`/etc/systemd/system/${INTERCONNECT_UNIT}`, INTERCONNECT_SERVICE_UNIT, '644'),
    `command -v restorecon > /dev/null 2>&1 && restorecon -R /etc/systemd/system /usr/local/sbin ${INTERCONNECT_DECABILL_DIR} || true`,
    'systemctl daemon-reload',
    `systemctl enable ${INTERCONNECT_UNIT} > /dev/null 2>&1 || true`,
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    buildWireguardProbeScript({ force: true }),
    `if command -v wg > /dev/null 2>&1 && [ -s ${INTERCONNECT_PRIVATE_KEY_FILE} ]; then echo "${INTERCONNECT_PUBLIC_KEY_MARKER} $(wg pubkey < ${INTERCONNECT_PRIVATE_KEY_FILE})"; fi`,
    `echo ${INTERCONNECT_TOOLING_READY_MARKER}`,
  ].join('\n');
}

/**
 * Installs FRR on demand (dynamic mode) from the distribution repositories and enables ospfd, bgpd and bfdd. Never
 * touches an existing frr.conf (the apply program refuses foreign configurations). Prints
 * {@link INTERCONNECT_FRR_FOREIGN_MARKER} when a configuration not written by Decabill exists,
 * {@link INTERCONNECT_FRR_UNAVAILABLE_MARKER} when FRR cannot be installed, else {@link INTERCONNECT_FRR_READY_MARKER}.
 */
export function buildFrrInstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    'FRR_OK=1',
    '{',
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    'if ! command -v vtysh > /dev/null 2>&1; then',
    '  pkg_update',
    '  if pkg_install frr; then',
    `    grep -qx frr ${INTERCONNECT_INSTALLED_PACKAGES_FILE} 2> /dev/null || echo frr >> ${INTERCONNECT_INSTALLED_PACKAGES_FILE}`,
    '  else',
    '    FRR_OK=0; log "frr is not available on this system"',
    '  fi',
    'fi',
    `if [ $FRR_OK = 1 ] && [ -f ${INTERCONNECT_SYSTEM_FRR_DAEMONS} ]; then`,
    '  for d in ospfd bgpd bfdd; do',
    `    if grep -qE "^$d=" ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; then sed -i -E "s/^$d=.*/$d=yes/" ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; else echo "$d=yes" >> ${INTERCONNECT_SYSTEM_FRR_DAEMONS}; fi`,
    '  done',
    '  systemctl enable frr > /dev/null 2>&1 || true',
    '  timeout 60 systemctl stop frr || true',
    '  timeout 60 systemctl start frr || FRR_OK=0',
    'fi',
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    `if [ $FRR_OK != 1 ]; then echo ${INTERCONNECT_FRR_UNAVAILABLE_MARKER}; exit 0; fi`,
    `if [ -f ${INTERCONNECT_SYSTEM_FRR_CONF} ] && ! grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF} && grep -qE '^[[:space:]]*(router|interface|ip route|ipv6 route)[[:space:]]' ${INTERCONNECT_SYSTEM_FRR_CONF}; then echo ${INTERCONNECT_FRR_FOREIGN_MARKER}; exit 0; fi`,
    `echo ${INTERCONNECT_FRR_READY_MARKER}`,
  ].join('\n');
}

/**
 * Removes the tooling (uninstall flag): every `dic-*` link, the policy table, the FRR configuration Decabill wrote,
 * the unit, the apply program and the state directory (with the host key). Packages Decabill installed are removed
 * (FRR only while its configuration is Decabill's). Prints {@link INTERCONNECT_TOOLING_REMOVED_MARKER}.
 */
export function buildInterconnectUninstallScript(): string {
  return [
    'set -e',
    'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
    '{',
    'for D in /sys/class/net/dic-*; do',
    '  [ -e "$D" ] || continue',
    '  IF="${D##*/}"',
    '  [[ "$IF" =~ ^dic-[0-9a-f]{8}$ ]] || continue',
    '  ip link del dev "$IF" 2> /dev/null || true',
    'done',
    `nft delete table inet ${INTERCONNECT_NFT_TABLE} 2> /dev/null || true`,
    INTERCONNECT_WG_APPARMOR_REMOVE,
    'for IPT in iptables ip6tables; do',
    '  command -v "$IPT" > /dev/null 2>&1 || continue',
    '  for DIR in -i -o; do N=0; while [ $N -lt 16 ] && "$IPT" -w -D DOCKER-USER "$DIR" dic-+ -j ACCEPT 2> /dev/null; do N=$((N + 1)); done; done',
    'done',
    'FRR_OURS=0',
    `if grep -qxF '${INTERCONNECT_FRR_MANAGED_MARKER}' ${INTERCONNECT_SYSTEM_FRR_CONF} 2> /dev/null; then`,
    '  FRR_OURS=1',
    `  printf '%s\\nfrr defaults traditional\\n' '${INTERCONNECT_FRR_MANAGED_MARKER}' > ${INTERCONNECT_SYSTEM_FRR_CONF}`,
    '  timeout 60 systemctl stop frr 2> /dev/null || true',
    '  systemctl disable frr > /dev/null 2>&1 || true',
    'fi',
    `if [ -s ${INTERCONNECT_INSTALLED_PACKAGES_FILE} ]; then`,
    buildHostPackageLockScript(),
    buildHostPackageManagerScript(),
    '  REMOVE=""',
    `  for p in $(cat ${INTERCONNECT_INSTALLED_PACKAGES_FILE}); do`,
    '    case "$p" in',
    '      frr) [ $FRR_OURS = 1 ] && REMOVE="$REMOVE frr" ;;',
    '      wireguard-tools) REMOVE="$REMOVE wireguard-tools" ;;',
    '    esac',
    '  done',
    '  [ -n "${REMOVE// /}" ] && pkg_remove $REMOVE',
    'fi',
    `systemctl disable ${INTERCONNECT_UNIT} > /dev/null 2>&1 || true`,
    `rm -f /etc/systemd/system/${INTERCONNECT_UNIT} ${INTERCONNECT_APPLY_BIN}`,
    'systemctl daemon-reload || true',
    `rm -rf ${INTERCONNECT_HOST_DIR} ${INTERCONNECT_RUN_DIR}`,
    `} >> ${INTERCONNECT_INSTALL_LOG} 2>&1`,
    `echo ${INTERCONNECT_TOOLING_REMOVED_MARKER}`,
  ].join('\n');
}

/** Public key printed by the install or detect script (validated), else null. */
export function parseInterconnectPublicKey(stdout: string | undefined): string | null {
  const match = new RegExp(`^${INTERCONNECT_PUBLIC_KEY_MARKER} (\\S+)$`, 'm').exec(stdout ?? '');

  if (!match) return null;

  const key = validateWireguardKey(match[1]);

  return isValidationError(key) ? null : key.value;
}
