import { type NetworkFirewallRuleSpec, ruleChain } from '@decabill/network-manager-api';

import { NETWORK_MANAGER_NFT_TABLE } from '../../constants/network-manager.constants';

import { decabillRuleTag } from './ufw.utils';

const ESSENTIAL_ICMPV6_TYPES = [
  'destination-unreachable',
  'packet-too-big',
  'time-exceeded',
  'parameter-problem',
  'nd-router-solicit',
  'nd-router-advert',
  'nd-neighbor-solicit',
  'nd-neighbor-advert',
];

/** One nftables rule statement of the Decabill input or forward chain. */
export function buildNftRule(rule: NetworkFirewallRuleSpec, ruleId: string | null): string {
  const parts: string[] = [];
  const ip = rule.family === 'ipv6' ? 'ip6' : 'ip';

  // nftables matches a trailing `*` as a prefix wildcard in interface names.
  if (rule.inInterface) parts.push(`iifname "${rule.inInterface}"`);

  if (rule.outInterface) parts.push(`oifname "${rule.outInterface}"`);

  if (rule.source) {
    parts.push(`${ip} saddr ${rule.source}`);
  } else if (!rule.destination && rule.family !== 'both') {
    parts.push(`meta nfproto ${rule.family}`);
  }

  if (rule.destination) parts.push(`${ip} daddr ${rule.destination}`);

  if (rule.protocol === 'icmp') {
    parts.push(
      rule.family === 'ipv4'
        ? 'meta l4proto icmp'
        : rule.family === 'ipv6'
          ? 'meta l4proto ipv6-icmp'
          : 'meta l4proto { icmp, ipv6-icmp }',
    );
  } else if (rule.protocol === 'tcp' || rule.protocol === 'udp') {
    if (rule.portFrom !== null) {
      const port =
        rule.portTo !== null && rule.portTo !== rule.portFrom ? `${rule.portFrom}-${rule.portTo}` : `${rule.portFrom}`;

      parts.push(`${rule.protocol} dport ${port}`);
    } else {
      parts.push(`meta l4proto ${rule.protocol}`);
    }
  } else if (rule.protocol === 'gre' || rule.protocol === 'esp') {
    parts.push(`meta l4proto ${rule.protocol}`);
  }

  parts.push(rule.action === 'allow' ? 'accept' : rule.action === 'deny' ? 'drop' : 'reject');

  if (ruleId) {
    parts.push(`comment "${decabillRuleTag(ruleId)}"`);
  }

  return parts.join(' ');
}

/**
 * Complete `firewall.nft`: replaces the Decabill table atomically (`nft -f`). Default policy drop for incoming traffic;
 * established connections, loopback, essential ICMP (errors, IPv6 neighbour discovery) and the protected ports are
 * always accepted before any rule. Forward rules go to a forward chain with policy accept (never drop: Docker and
 * other routers on the host keep working); it exists only while there are forward rules.
 */
export function buildNftFirewallFile(params: {
  rules: ReadonlyArray<{ id: string; spec: NetworkFirewallRuleSpec }>;
  protectedPorts: readonly number[];
}): string {
  const protectedPorts = [...new Set(params.protectedPorts)].filter(
    (port) => Number.isInteger(port) && port > 0 && port < 65536,
  );
  const table = NETWORK_MANAGER_NFT_TABLE;
  const input = params.rules.filter((rule) => ruleChain(rule.spec) === 'input');
  const forward = params.rules.filter((rule) => ruleChain(rule.spec) === 'forward');
  const lines = [
    '#!/usr/sbin/nft -f',
    '# Managed by Decabill (Network Manager). Changes made here are overwritten.',
    `table inet ${table} {}`,
    `delete table inet ${table}`,
    `table inet ${table} {`,
    '  chain input {',
    '    type filter hook input priority 0; policy drop;',
    '    ct state established,related accept',
    '    ct state invalid drop',
    '    iif lo accept',
    // ICMP errors and IPv6 neighbour discovery always pass (path MTU, address resolution); echo requests only after
    // the rules, so an ICMP rule can still refuse them.
    '    icmp type { destination-unreachable, time-exceeded, parameter-problem } accept',
    `    icmpv6 type { ${ESSENTIAL_ICMPV6_TYPES.join(', ')} } accept`,
    ...(protectedPorts.length > 0
      ? [`    tcp dport { ${protectedPorts.join(', ')} } accept comment "decabill:protected"`]
      : []),
    ...input.map((rule) => `    ${buildNftRule(rule.spec, rule.id)}`),
    '    icmp type echo-request accept',
    '    icmpv6 type echo-request accept',
    '  }',
    ...(forward.length > 0
      ? [
          '  chain forward {',
          '    type filter hook forward priority 0; policy accept;',
          ...forward.map((rule) => `    ${buildNftRule(rule.spec, rule.id)}`),
          '  }',
        ]
      : []),
    '}',
    '',
  ];

  return lines.join('\n');
}

/** Rule ids (`decabill:<uuid>` comments) present in `nft list table inet decabill` output. */
export function parseNftDecabillRuleIds(output: string): string[] {
  return [...output.matchAll(/comment "decabill:([a-f0-9-]{36})"/g)].map((match) => match[1]);
}
