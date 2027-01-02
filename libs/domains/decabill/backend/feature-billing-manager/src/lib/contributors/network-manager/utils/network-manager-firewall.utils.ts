import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import {
  NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY,
  NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY,
  NETWORK_MANAGER_FIREWALLD_ZONE,
  NETWORK_MANAGER_NFT_TABLE,
  type NetworkFirewallBackend,
} from '../constants/network-manager.constants';

import {
  interfaceWildcardPrefix,
  ruleChain,
  type NetworkFirewallRuleSpec,
  type NetworkRuleFamily,
} from './network-manager-validation.utils';

/**
 * Translation of the unified rule model into the commands of each firewall backend. Inputs are validated specs
 * ({@link normalizeFirewallRule}); comments are additionally single-quoted. Pure, exported for tests.
 */

/** Decabill rules carry this tag (ufw comments, nftables comments) so listings can tell them apart. */
export function decabillRuleTag(ruleId: string): string {
  return `decabill:${ruleId}`;
}

/**
 * Whether the backend can express the rule (null) or why not. ufw has no ICMP rules on its command line; firewalld
 * cannot match interfaces in rich rules: an incoming interface only as "accept everything from it" (bound to the
 * Decabill zone, exact names), forward rules only as allow rules of the Decabill policies.
 */
export function backendSupportsRule(backend: NetworkFirewallBackend, rule: NetworkFirewallRuleSpec): string | null {
  if (backend === 'ufw' && rule.protocol === 'icmp') {
    return 'ufw cannot manage ICMP rules';
  }

  if (backend === 'firewalld') {
    const kind = firewalldRuleKind(rule);

    if (kind === 'zone-interface' && interfaceWildcardPrefix(rule.inInterface)) {
      return 'firewalld cannot match interface wildcards';
    }

    if (kind === 'unsupported-interface') {
      return 'firewalld can only accept all traffic of an interface (no other conditions)';
    }

    if (kind === 'unsupported-forward') {
      return 'firewalld forward rules need an interface and can only allow traffic';
    }
  }

  return null;
}

// ---- ufw ----

/** ufw (iptables) writes interface wildcards with `+`. */
function ufwInterface(name: string): string {
  const prefix = interfaceWildcardPrefix(name);

  return prefix !== null ? `${prefix}+` : name;
}

/** `route ` for forward rules (`ufw route allow ...`), else empty. */
function ufwRoutePrefix(rule: NetworkFirewallRuleSpec): string {
  return ruleChain(rule) === 'forward' ? 'route ' : '';
}

/** Arguments after `ufw [route]` / `ufw [route] delete` (without the comment). */
export function buildUfwRuleArgs(rule: NetworkFirewallRuleSpec): string {
  const parts: string[] = [rule.action];

  if (rule.inInterface) {
    parts.push('in', 'on', ufwInterface(rule.inInterface));
  }

  if (rule.outInterface) {
    parts.push('out', 'on', ufwInterface(rule.outInterface));
  }

  if (rule.protocol !== 'any' && rule.protocol !== 'icmp') {
    parts.push('proto', rule.protocol);
  }

  parts.push('from', ufwSource(rule.source, rule.family), 'to', rule.destination ?? 'any');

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

  return `ufw ${ufwRoutePrefix(rule)}${buildUfwRuleArgs(rule)} comment ${shellSingleQuote(comment)}`;
}

export function buildUfwDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  // A rule that is already gone must not fail the change.
  return `ufw ${ufwRoutePrefix(rule)}delete ${buildUfwRuleArgs(rule)} || true`;
}

function ufwSource(source: string | null, family: NetworkRuleFamily): string {
  if (source) return source;

  if (family === 'ipv4') return '0.0.0.0/0';

  if (family === 'ipv6') return '::/0';

  return 'any';
}

// ---- firewalld ----

/**
 * How firewalld expresses a rule:
 * - `rich`: rich rule of the default zone (input rules without interface),
 * - `zone-interface`: input "accept everything from this interface" bound to the Decabill zone (target ACCEPT),
 * - `forward-out` / `forward-in`: rich rule of the Decabill policy for traffic leaving / entering the Decabill zone
 *   (interfaces of forward rules are matched by their zone membership, not by name),
 * - `unsupported-*`: cannot be expressed (see {@link backendSupportsRule}).
 */
export type FirewalldRuleKind =
  | 'rich'
  | 'zone-interface'
  | 'forward-out'
  | 'forward-in'
  | 'unsupported-interface'
  | 'unsupported-forward';

export function firewalldRuleKind(rule: NetworkFirewallRuleSpec): FirewalldRuleKind {
  if (ruleChain(rule) === 'forward') {
    if (rule.action !== 'allow') return 'unsupported-forward';

    if (rule.inInterface) return 'forward-out';

    if (rule.outInterface) return 'forward-in';

    return 'unsupported-forward';
  }

  if (!rule.inInterface) return 'rich';

  const acceptAll =
    rule.action === 'allow' &&
    rule.protocol === 'any' &&
    rule.portFrom === null &&
    !rule.source &&
    !rule.destination &&
    rule.family === 'both';

  return acceptAll ? 'zone-interface' : 'unsupported-interface';
}

/** Rich rules of a rule (one per family when the rule needs a family but has no source). */
export function buildFirewalldRichRules(rule: NetworkFirewallRuleSpec): string[] {
  // firewalld refuses a rich rule without any element ("rule accept" is INVALID_RULE): a rule that matches everything
  // gets an explicit match-all destination per family instead.
  const matchesAll = !rule.source && !rule.destination && rule.portFrom === null && rule.protocol === 'any';
  const families: Array<'ipv4' | 'ipv6' | null> =
    rule.family === 'both' ? (rule.protocol === 'icmp' || matchesAll ? ['ipv4', 'ipv6'] : [null]) : [rule.family];

  return families.map((family) => {
    const parts = ['rule'];

    if (family) parts.push(`family="${family}"`);

    if (rule.source) parts.push(`source address="${rule.source}"`);

    if (rule.destination) parts.push(`destination address="${rule.destination}"`);
    else if (matchesAll) parts.push(`destination address="${family === 'ipv6' ? '::/0' : '0.0.0.0/0'}"`);

    if (rule.protocol === 'icmp') {
      parts.push(`protocol value="${family === 'ipv6' ? 'ipv6-icmp' : 'icmp'}"`);
    } else if (rule.portFrom !== null) {
      const port =
        rule.portTo !== null && rule.portTo !== rule.portFrom ? `${rule.portFrom}-${rule.portTo}` : `${rule.portFrom}`;

      parts.push(`port port="${port}" protocol="${rule.protocol}"`);
    } else if (rule.protocol !== 'any') {
      parts.push(`protocol value="${rule.protocol}"`);
    }

    parts.push(rule.action === 'allow' ? 'accept' : rule.action === 'deny' ? 'drop' : 'reject');

    return parts.join(' ');
  });
}

/** Native representation of a firewalld rule (listing, presence check). */
export function describeFirewalldRule(rule: NetworkFirewallRuleSpec): string[] {
  const kind = firewalldRuleKind(rule);

  if (kind === 'zone-interface') {
    return [`zone ${NETWORK_MANAGER_FIREWALLD_ZONE} interface ${rule.inInterface}`];
  }

  if (kind === 'forward-out' || kind === 'forward-in') {
    return buildFirewalldRichRules(rule).map((rich) => `policy ${firewalldPolicyOf(kind)} ${rich}`);
  }

  return buildFirewalldRichRules(rule);
}

function firewalldPolicyOf(kind: 'forward-out' | 'forward-in'): string {
  return kind === 'forward-out' ? NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY : NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY;
}

/**
 * Creates the Decabill zone (and a Decabill policy) when missing; idempotent. The `--info-*` checks run without `-q`:
 * firewalld refuses `-q` with them (exit 2), which made every second run fail on NAME_CONFLICT.
 */
function firewalldSetupCommands(tool: string, kind: FirewalldRuleKind): string[] {
  const permanent = tool === 'firewall-cmd' ? ' --permanent' : '';
  const zone = NETWORK_MANAGER_FIREWALLD_ZONE;
  const commands = [
    `${tool}${permanent} --info-zone=${zone} > /dev/null 2>&1 || { ${tool} -q${permanent} --new-zone=${zone} && ${tool} -q${permanent} --zone=${zone} --set-target=ACCEPT; }`,
  ];

  if (kind === 'forward-out' || kind === 'forward-in') {
    const policy = firewalldPolicyOf(kind);
    const [ingress, egress] = kind === 'forward-out' ? [zone, 'ANY'] : ['ANY', zone];

    commands.push(
      `${tool}${permanent} --info-policy=${policy} > /dev/null 2>&1 || { ${tool} -q${permanent} --new-policy=${policy} && ${tool} -q${permanent} --policy=${policy} --add-ingress-zone=${ingress} && ${tool} -q${permanent} --policy=${policy} --add-egress-zone=${egress} && ${tool} -q${permanent} --policy=${policy} --set-target=CONTINUE; }`,
    );
  }

  return commands;
}

/** Permanent (or offline) add / remove commands of a rule, without the reload. */
function firewalldRuleCommands(
  tool: 'firewall-cmd' | 'firewall-offline-cmd',
  rule: NetworkFirewallRuleSpec,
  add: boolean,
) {
  const permanent = tool === 'firewall-cmd' ? ' --permanent' : '';
  const kind = firewalldRuleKind(rule);
  const suffix = add ? '' : ' || true';
  const verb = add ? 'add' : 'remove';

  if (kind === 'zone-interface') {
    return [
      ...(add ? firewalldSetupCommands(tool, kind) : []),
      `${tool} -q${permanent} --zone=${NETWORK_MANAGER_FIREWALLD_ZONE} --${verb}-interface=${rule.inInterface}${suffix}`,
    ];
  }

  const target = kind === 'forward-out' || kind === 'forward-in' ? ` --policy=${firewalldPolicyOf(kind)}` : '';

  return [
    ...(add && target ? firewalldSetupCommands(tool, kind) : []),
    ...buildFirewalldRichRules(rule).map(
      (rich) => `${tool} -q${permanent}${target} --${verb}-rich-rule=${shellSingleQuote(rich)}${suffix}`,
    ),
  ];
}

export function buildFirewalldAddCommand(rule: NetworkFirewallRuleSpec): string {
  return [...firewalldRuleCommands('firewall-cmd', rule, true), 'firewall-cmd -q --reload'].join('\n');
}

export function buildFirewalldDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  return [...firewalldRuleCommands('firewall-cmd', rule, false), 'firewall-cmd -q --reload'].join('\n');
}

/** firewalld not running: change the permanent configuration only (`firewall-offline-cmd`, no reload). */
export function buildFirewalldOfflineAddCommand(rule: NetworkFirewallRuleSpec): string {
  return firewalldRuleCommands('firewall-offline-cmd', rule, true).join('\n');
}

export function buildFirewalldOfflineDeleteCommand(rule: NetworkFirewallRuleSpec): string {
  return firewalldRuleCommands('firewall-offline-cmd', rule, false).join('\n');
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
