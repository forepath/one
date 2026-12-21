import { shellSingleQuote } from '../../../utils/scripts/env.utils';
import { NETWORK_MANAGER_NFT_TABLE, type NetworkFirewallBackend } from '../constants/network-manager.constants';

import type { NetworkFirewallRuleSpec, NetworkRuleFamily } from './network-manager-validation.utils';

/**
 * Translation of the unified rule model into the commands of each firewall backend. Inputs are validated specs
 * ({@link normalizeFirewallRule}); comments are additionally single-quoted. Pure, exported for tests.
 */

/** Decabill rules carry this tag (ufw comments, nftables comments) so listings can tell them apart. */
export function decabillRuleTag(ruleId: string): string {
  return `decabill:${ruleId}`;
}

/** Whether the backend can express the rule (ufw has no ICMP rules on its command line). */
export function backendSupportsRule(backend: NetworkFirewallBackend, rule: NetworkFirewallRuleSpec): string | null {
  if (backend === 'ufw' && rule.protocol === 'icmp') {
    return 'ufw cannot manage ICMP rules';
  }

  return null;
}

// ---- ufw ----

/** Arguments after `ufw` / `ufw delete` (without the comment). */
export function buildUfwRuleArgs(rule: NetworkFirewallRuleSpec): string {
  const parts: string[] = [rule.action];

  if (rule.protocol === 'tcp' || rule.protocol === 'udp') {
    parts.push('proto', rule.protocol);
  }

  parts.push('from', ufwSource(rule.source, rule.family), 'to', 'any');

  if (rule.portFrom !== null) {
    parts.push(
      'port',
      rule.portTo !== null && rule.portTo !== rule.portFrom ? `${rule.portFrom}:${rule.portTo}` : `${rule.portFrom}`,
    );
  }

  return parts.join(' ');
}

export function buildUfwAddCommand(rule: NetworkFirewallRuleSpec, ruleId: string): string {
  const comment = [decabillRuleTag(ruleId), rule.comment].filter(Boolean).join(' ');

  return `ufw ${buildUfwRuleArgs(rule)} comment ${shellSingleQuote(comment)}`;
}

export function buildUfwDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  // A rule that is already gone must not fail the change.
  return `ufw delete ${buildUfwRuleArgs(rule)} || true`;
}

function ufwSource(source: string | null, family: NetworkRuleFamily): string {
  if (source) return source;

  if (family === 'ipv4') return '0.0.0.0/0';

  if (family === 'ipv6') return '::/0';

  return 'any';
}

// ---- firewalld ----

/** Rich rules of a rule (one per family when the rule needs a family but has no source). */
export function buildFirewalldRichRules(rule: NetworkFirewallRuleSpec): string[] {
  const families: Array<'ipv4' | 'ipv6' | null> =
    rule.family === 'both' ? (rule.protocol === 'icmp' ? ['ipv4', 'ipv6'] : [null]) : [rule.family];

  return families.map((family) => {
    const parts = ['rule'];

    if (family) parts.push(`family="${family}"`);

    if (rule.source) parts.push(`source address="${rule.source}"`);

    if (rule.protocol === 'icmp') {
      parts.push(`protocol value="${family === 'ipv6' ? 'ipv6-icmp' : 'icmp'}"`);
    } else if (rule.portFrom !== null) {
      const port =
        rule.portTo !== null && rule.portTo !== rule.portFrom ? `${rule.portFrom}-${rule.portTo}` : `${rule.portFrom}`;

      parts.push(`port port="${port}" protocol="${rule.protocol}"`);
    } else if (rule.protocol === 'tcp' || rule.protocol === 'udp') {
      parts.push(`protocol value="${rule.protocol}"`);
    }

    parts.push(rule.action === 'allow' ? 'accept' : rule.action === 'deny' ? 'drop' : 'reject');

    return parts.join(' ');
  });
}

export function buildFirewalldAddCommand(rule: NetworkFirewallRuleSpec): string {
  return [
    ...buildFirewalldRichRules(rule).map(
      (rich) => `firewall-cmd -q --permanent --add-rich-rule=${shellSingleQuote(rich)}`,
    ),
    'firewall-cmd -q --reload',
  ].join('\n');
}

export function buildFirewalldDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  return [
    ...buildFirewalldRichRules(rule).map(
      (rich) => `firewall-cmd -q --permanent --remove-rich-rule=${shellSingleQuote(rich)} || true`,
    ),
    'firewall-cmd -q --reload',
  ].join('\n');
}

/** firewalld not running: change the permanent configuration only (`firewall-offline-cmd`, no reload). */
export function buildFirewalldOfflineAddCommand(rule: NetworkFirewallRuleSpec): string {
  return buildFirewalldRichRules(rule)
    .map((rich) => `firewall-offline-cmd -q --add-rich-rule=${shellSingleQuote(rich)}`)
    .join('\n');
}

export function buildFirewalldOfflineDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  return buildFirewalldRichRules(rule)
    .map((rich) => `firewall-offline-cmd -q --remove-rich-rule=${shellSingleQuote(rich)} || true`)
    .join('\n');
}

// ---- nftables (Decabill table) ----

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

/** One nftables rule statement of the Decabill input chain. */
export function buildNftRule(rule: NetworkFirewallRuleSpec, ruleId: string | null): string {
  const parts: string[] = [];

  if (rule.source) {
    parts.push(`${rule.family === 'ipv6' ? 'ip6' : 'ip'} saddr ${rule.source}`);
  } else if (rule.family !== 'both') {
    parts.push(`meta nfproto ${rule.family}`);
  }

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
 * always accepted before any rule.
 */
export function buildNftFirewallFile(params: {
  rules: ReadonlyArray<{ id: string; spec: NetworkFirewallRuleSpec }>;
  protectedPorts: readonly number[];
}): string {
  const protectedPorts = [...new Set(params.protectedPorts)].filter(
    (port) => Number.isInteger(port) && port > 0 && port < 65536,
  );
  const table = NETWORK_MANAGER_NFT_TABLE;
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
    ...params.rules.map((rule) => `    ${buildNftRule(rule.spec, rule.id)}`),
    '    icmp type echo-request accept',
    '    icmpv6 type echo-request accept',
    '  }',
    '}',
    '',
  ];

  return lines.join('\n');
}

/** Rule ids (`decabill:<uuid>` comments) present in `nft list table inet decabill` output. */
export function parseNftDecabillRuleIds(output: string): string[] {
  return [...output.matchAll(/comment "decabill:([a-f0-9-]{36})"/g)].map((match) => match[1]);
}

/** Native add / delete commands of a rule on ufw and firewalld (nftables regenerates its file instead). */
export function buildNativeRuleCommands(
  backend: 'ufw' | 'firewalld',
  rule: NetworkFirewallRuleSpec,
  ruleId: string,
): { add: string; remove: string } {
  return backend === 'ufw'
    ? { add: buildUfwAddCommand(rule, ruleId), remove: buildUfwDeleteCommand(rule) }
    : { add: buildFirewalldAddCommand(rule), remove: buildFirewalldDeleteCommand(rule) };
}
