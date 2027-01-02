import { type NetworkFirewallRuleSpec, type NetworkHostState, ruleChain } from '@decabill/network-manager-api';

/** Interface name prefix of a wildcard (`dic-*` → `dic-`), null for an exact name or none. */
export function interfaceWildcardPrefix(name: string | null | undefined): string | null {
  return name && name.endsWith('*') ? name.slice(0, -1) : null;
}

/** Whether an interface match (exact or wildcard) covers the interface `name`. */
export function interfaceMatches(match: string | null | undefined, name: string): boolean {
  if (!match) return true;

  const prefix = interfaceWildcardPrefix(match);

  return prefix !== null ? name.startsWith(prefix) : match === name;
}

/**
 * Whether a rule blocks (deny / reject) traffic to one of the protected TCP ports. Forward rules never do; an input
 * rule bound to an interface only when it matches the primary interface (unknown primary interface: conservative).
 */
export function ruleBlocksProtectedPort(
  rule: NetworkFirewallRuleSpec,
  protectedPorts: readonly number[],
  primaryInterface?: string | null,
): boolean {
  if (rule.action === 'allow') return false;

  if (ruleChain(rule) === 'forward') return false;

  if (rule.inInterface && primaryInterface && !interfaceMatches(rule.inInterface, primaryInterface)) return false;

  if (rule.protocol !== 'tcp' && rule.protocol !== 'any') return false;

  return protectedPorts.some((port) => coversPort(rule, port));
}

/** Whether an allow rule (from any source) opens a protected port: removing it could lock Decabill out. */
export function ruleAllowsProtectedPort(rule: NetworkFirewallRuleSpec, protectedPorts: readonly number[]): boolean {
  if (rule.action !== 'allow' || rule.source !== null) return false;

  if (ruleChain(rule) === 'forward' || rule.inInterface || rule.destination) return false;

  if (rule.protocol !== 'tcp' && rule.protocol !== 'any') return false;

  return protectedPorts.some((port) => coversPort(rule, port));
}

function coversPort(rule: NetworkFirewallRuleSpec, port: number): boolean {
  if (rule.portFrom === null || rule.portTo === null) return true;

  return port >= rule.portFrom && port <= rule.portTo;
}

/** Human-readable port of a rule (`80`, `8000-8100`) or null. */
export function formatRulePort(rule: Pick<NetworkFirewallRuleSpec, 'portFrom' | 'portTo'>): string | null {
  if (rule.portFrom === null) return null;

  return rule.portTo !== null && rule.portTo !== rule.portFrom ? `${rule.portFrom}-${rule.portTo}` : `${rule.portFrom}`;
}

export function protectedPorts(state: Pick<NetworkHostState, 'sshPorts'>, agentPort: number): number[] {
  return [...new Set([...state.sshPorts, agentPort])].sort((a, b) => a - b);
}
