import { INTERCONNECT_NFT_TABLE } from '../../constants/host/interconnect-host.constants';
import type { HostDesiredState, HostNetworkUse, HostPolicyRule } from '../../types/interconnect-host-state.types';
import { cidrRange } from '../validation/interconnect-cidr.utils';

import { assertCidr, assertInteger, assertInterfaceName } from './interconnect-assertions.utils';

export function nftSet(values: readonly string[]): string {
  return values.length === 1 ? values[0] : `{ ${values.join(', ')} }`;
}

export function nftInterfaces(interfaces: readonly string[]): string {
  interfaces.forEach(assertInterfaceName);

  return nftSet(interfaces.map((name) => `"${name}"`));
}

export function splitFamilies(cidrs: readonly string[]): { ipv4: string[]; ipv6: string[] } {
  const result = { ipv4: [] as string[], ipv6: [] as string[] };

  for (const cidr of cidrs) {
    const range = cidrRange(assertCidr(cidr, 'policy address', true));

    if (range) result[range.family].push(range.cidr);
  }

  return result;
}

export function protocolMatch(rule: HostPolicyRule, family: 'ipv4' | 'ipv6' | null): string | null {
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

export function nftComment(comment: string): string {
  return /^[A-Za-z0-9 _.,:()/+-]{1,64}$/.test(comment) ? ` comment "${comment}"` : '';
}

/** One policy rule as nftables rules (split per address family: `ip` / `ip6` matches cannot mix). */
export function policyRuleLines(match: string, rule: HostPolicyRule): string[] {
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

export function addressMatchLines(
  match: string,
  cidrs: readonly string[],
  direction: 'saddr' | 'daddr',
  verdict: string,
): string[] {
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
export function networkUseLines(uses: readonly HostNetworkUse[]): { input: string[]; forward: string[] } {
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
