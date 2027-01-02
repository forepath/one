import type { NETWORK_FIREWALL_BACKENDS } from '../constants/network-firewall-rule.constants';

/**
 * Strict validation of everything that ends up in a host command (rules, addresses, routes, NAT, interface names).
 * Pure: every function returns the normalized value or an error message (no exceptions), so the service decides how to
 * answer. Values that pass are safe to put into a shell command unquoted (no metacharacters can pass).
 */

export type NetworkFamily = 'ipv4' | 'ipv6';

export type NetworkRuleFamily = NetworkFamily | 'both';

export type NetworkRuleAction = 'allow' | 'deny' | 'reject';

export type NetworkRuleProtocol = 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';

/** Netfilter chain of a rule: traffic to the host (`input`) or routed through it (`forward`). */
export type NetworkRuleChain = 'input' | 'forward';

/**
 * Unified firewall rule. The fields after `comment` are optional so rows stored before they existed stay valid: a
 * missing `chain` is `input`, missing interfaces and destination match everything (see {@link ruleChain}).
 */
export interface NetworkFirewallRuleSpec {
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  /** Single port or range `from-to` (tcp / udp only); null = every port. */
  portFrom: number | null;
  portTo: number | null;
  /** Normalized source network (`a.b.c.d/n`, `x::/n`); null = any source. */
  source: string | null;
  /** Family; with a source or destination it is their family. */
  family: NetworkRuleFamily;
  comment: string;
  /** Default `input`. `forward` rules are module-only (owned rows). */
  chain?: NetworkRuleChain;
  /** Incoming interface: exact name or a prefix wildcard (`dic-*`, stored with `*`; wildcards are module-only). */
  inInterface?: string | null;
  /** Outgoing interface (forward rules only; exact name or prefix wildcard). */
  outInterface?: string | null;
  /** Normalized destination network; null = any destination. */
  destination?: string | null;
}

export interface NetworkFirewallRuleInput {
  action?: unknown;
  protocol?: unknown;
  port?: unknown;
  source?: unknown;
  family?: unknown;
  comment?: unknown;
  chain?: unknown;
  inInterface?: unknown;
  outInterface?: unknown;
  destination?: unknown;
}

/**
 * Who creates the rule: customers and admins (`customer`) may set an exact incoming interface on input rules; the
 * forward chain, outgoing interfaces and interface wildcards are reserved for add-on modules (`module`, owned rows).
 */
export type NetworkRuleScope = 'customer' | 'module';

export type NetworkFirewallBackend = (typeof NETWORK_FIREWALL_BACKENDS)[number];
