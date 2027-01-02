import { type NetworkFirewallRuleSpec, ruleChain } from '@decabill/network-manager-api';
import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import {
  NETWORK_MANAGER_FIREWALLD_FORWARD_POLICY,
  NETWORK_MANAGER_FIREWALLD_REVERSE_POLICY,
  NETWORK_MANAGER_FIREWALLD_ZONE,
} from '../../constants/network-manager.constants';
import type { FirewalldRuleKind } from '../../types/network-detect.types';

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
): string[] {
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
