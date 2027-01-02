import type {
  NetworkRuleAction,
  NetworkRuleChain,
  NetworkRuleFamily,
  NetworkRuleProtocol,
} from '../types/network-firewall-rule.types';

export const NETWORK_RULE_ACTIONS: readonly NetworkRuleAction[] = ['allow', 'deny', 'reject'];

export const NETWORK_RULE_PROTOCOLS: readonly NetworkRuleProtocol[] = ['tcp', 'udp', 'icmp', 'gre', 'esp', 'any'];

export const NETWORK_RULE_FAMILIES: readonly NetworkRuleFamily[] = ['ipv4', 'ipv6', 'both'];

export const NETWORK_RULE_CHAINS: readonly NetworkRuleChain[] = ['input', 'forward'];

/** Wildcard interface prefixes: a valid interface name start, at most 14 characters before `*` (or iptables `+`). */
export const INTERFACE_WILDCARD_PATTERN = /^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,13})[*+]$/;

/** Firewall backends the Network Manager can manage. */
export const NETWORK_FIREWALL_BACKENDS = ['ufw', 'firewalld', 'nftables'] as const;

export const MAX_NETWORK_RULE_COMMENT_LENGTH = 64;

/** Linux interface names (IFNAMSIZ 15, no slashes or whitespace). */
export const NETWORK_INTERFACE_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,14}$/;

/** Rule comments: letters, digits, space and a few punctuation marks (end up quoted in shell commands). */
export const NETWORK_RULE_COMMENT_PATTERN = /^[\p{L}\p{N} _.,:()/+-]*$/u;
