import { type NetworkFirewallRuleSpec, type NetworkRuleFamily, ruleChain } from '@decabill/network-manager-api';
import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import { interfaceWildcardPrefix } from './protected-ports.utils';

/**
 * Translation of the unified rule model into the commands of each firewall backend. Inputs are validated specs
 * ({@link normalizeFirewallRule}); comments are additionally single-quoted. Pure, exported for tests.
 */

/** Decabill rules carry this tag (ufw comments, nftables comments) so listings can tell them apart. */
export function decabillRuleTag(ruleId: string): string {
  return `decabill:${ruleId}`;
}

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
