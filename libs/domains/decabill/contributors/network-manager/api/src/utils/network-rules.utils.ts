import {
  INTERFACE_WILDCARD_PATTERN,
  MAX_NETWORK_RULE_COMMENT_LENGTH,
  NETWORK_INTERFACE_NAME_PATTERN,
  NETWORK_RULE_ACTIONS,
  NETWORK_RULE_CHAINS,
  NETWORK_RULE_COMMENT_PATTERN,
  NETWORK_RULE_FAMILIES,
  NETWORK_RULE_PROTOCOLS,
} from '../constants/network-firewall-rule.constants';
import type {
  NetworkFirewallRuleInput,
  NetworkFirewallRuleSpec,
  NetworkRuleAction,
  NetworkRuleChain,
  NetworkRuleFamily,
  NetworkRuleProtocol,
  NetworkRuleScope,
} from '../types/network-firewall-rule.types';
import type { NetworkCidr, ValidationResult } from '../types/network-validation.types';

import { isValidationError, parseCidr } from './network-addresses.utils';

/** Chain of a rule (`input` for rows stored before chains existed). */
export function ruleChain(rule: Pick<NetworkFirewallRuleSpec, 'chain'>): NetworkRuleChain {
  return rule.chain === 'forward' ? 'forward' : 'input';
}

/**
 * Interface of a rule: an exact name ({@link validateInterfaceName}) or, with `allowWildcard`, a prefix wildcard
 * (`dic-*` or `dic-+`, normalized to `dic-*`).
 */
export function validateRuleInterface(
  raw: unknown,
  options: { allowWildcard?: boolean } = {},
): ValidationResult<string> {
  if (typeof raw === 'string') {
    const wildcard = INTERFACE_WILDCARD_PATTERN.exec(raw.trim());

    if (wildcard) {
      return options.allowWildcard ? { value: `${wildcard[1]}*` } : { error: 'Interface wildcards are not supported' };
    }
  }

  const exact = validateInterfaceName(raw);

  if (isValidationError(exact)) return exact;

  if (exact.value === 'lo') {
    return { error: 'Rules on the loopback interface cannot be managed' };
  }

  return exact;
}

export function validateInterfaceName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string' || !NETWORK_INTERFACE_NAME_PATTERN.test(raw.trim())) {
    return { error: 'Invalid interface name' };
  }

  const name = raw.trim();

  if (name === '.' || name === '..') {
    return { error: 'Invalid interface name' };
  }

  return { value: name };
}

export function validatePort(raw: unknown): ValidationResult<number> {
  const value = typeof raw === 'string' && /^\d{1,5}$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : raw;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    return { error: 'Port must be between 1 and 65535' };
  }

  return { value };
}

/** `80`, `8000-8100` or `8000:8100`; empty = every port. */
export function parsePortRange(raw: unknown): ValidationResult<{ from: number; to: number } | null> {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return { value: null };
  }

  if (typeof raw === 'number') {
    const port = validatePort(raw);

    return isValidationError(port) ? port : { value: { from: port.value, to: port.value } };
  }

  if (typeof raw !== 'string') {
    return { error: 'Invalid port' };
  }

  const match = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/.exec(raw.trim());

  if (!match) {
    return { error: 'Invalid port' };
  }

  const from = validatePort(match[1]);
  const to = validatePort(match[2] ?? match[1]);

  if (isValidationError(from)) return from;

  if (isValidationError(to)) return to;

  if (to.value < from.value) {
    return { error: 'Port range must be ascending' };
  }

  return { value: { from: from.value, to: to.value } };
}

export function validateRuleComment(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { value: '' };
  }

  if (typeof raw !== 'string') {
    return { error: 'Comment must be a string' };
  }

  const comment = raw.trim().replace(/\s+/g, ' ');

  if (comment.length > MAX_NETWORK_RULE_COMMENT_LENGTH) {
    return { error: `Comment must be at most ${MAX_NETWORK_RULE_COMMENT_LENGTH} characters` };
  }

  if (!NETWORK_RULE_COMMENT_PATTERN.test(comment)) {
    return { error: 'Comment contains unsupported characters' };
  }

  return { value: comment };
}

export function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim());
}

/** Normalizes a firewall rule request (see {@link NetworkFirewallRuleSpec}). */
export function normalizeFirewallRule(
  input: NetworkFirewallRuleInput,
  options: { scope?: NetworkRuleScope } = {},
): ValidationResult<NetworkFirewallRuleSpec> {
  const moduleScope = options.scope === 'module';
  const action = input.action;
  const protocol = input.protocol ?? 'tcp';
  const chainRaw = isBlank(input.chain) ? 'input' : input.chain;

  if (typeof action !== 'string' || !(NETWORK_RULE_ACTIONS as readonly string[]).includes(action)) {
    return { error: 'action must be one of allow, deny, reject' };
  }

  if (typeof protocol !== 'string' || !(NETWORK_RULE_PROTOCOLS as readonly string[]).includes(protocol)) {
    return { error: 'protocol must be one of tcp, udp, icmp, gre, esp, any' };
  }

  if (typeof chainRaw !== 'string' || !(NETWORK_RULE_CHAINS as readonly string[]).includes(chainRaw)) {
    return { error: 'chain must be one of input, forward' };
  }

  const chain = chainRaw as NetworkRuleChain;

  if (chain === 'forward' && !moduleScope) {
    return { error: 'Forward rules are not supported' };
  }

  let inInterface: string | null = null;
  let outInterface: string | null = null;

  if (!isBlank(input.inInterface)) {
    const parsed = validateRuleInterface(input.inInterface, { allowWildcard: moduleScope });

    if (isValidationError(parsed)) return parsed;

    inInterface = parsed.value;
  }

  if (!isBlank(input.outInterface)) {
    if (chain !== 'forward') {
      return { error: 'An outgoing interface needs the forward chain' };
    }

    const parsed = validateRuleInterface(input.outInterface, { allowWildcard: moduleScope });

    if (isValidationError(parsed)) return parsed;

    outInterface = parsed.value;
  }

  const ports = parsePortRange(input.port);

  if (isValidationError(ports)) return ports;

  if (ports.value && protocol !== 'tcp' && protocol !== 'udp') {
    return { error: 'Ports need the protocol tcp or udp' };
  }

  let source: NetworkCidr | null = null;

  if (
    input.source !== undefined &&
    input.source !== null &&
    !(typeof input.source === 'string' && !input.source.trim())
  ) {
    const parsed = parseCidr(input.source);

    if (isValidationError(parsed)) return parsed;

    source = parsed.value;
  }

  let destination: NetworkCidr | null = null;

  if (!isBlank(input.destination)) {
    const parsed = parseCidr(input.destination);

    if (isValidationError(parsed)) return parsed;

    destination = parsed.value;
  }

  if (source && destination && source.family !== destination.family) {
    return { error: 'Source and destination must be of the same family' };
  }

  const addressFamily = source?.family ?? destination?.family ?? null;
  const familyRaw = input.family ?? addressFamily ?? 'both';

  if (typeof familyRaw !== 'string' || !(NETWORK_RULE_FAMILIES as readonly string[]).includes(familyRaw)) {
    return { error: 'family must be one of ipv4, ipv6, both' };
  }

  if (addressFamily && familyRaw !== addressFamily && familyRaw !== 'both') {
    return { error: source ? 'family does not match the source address' : 'family does not match the destination' };
  }

  const comment = validateRuleComment(input.comment);

  if (isValidationError(comment)) return comment;

  // A source / destination that matches everything is "any".
  const sourceCidr = source && source.prefixLength === 0 ? null : (source?.cidr ?? null);
  const destinationCidr = destination && destination.prefixLength === 0 ? null : (destination?.cidr ?? null);
  const family: NetworkRuleFamily = addressFamily ?? (familyRaw as NetworkRuleFamily);
  const extended = chain === 'forward' || inInterface !== null || destinationCidr !== null;

  return {
    value: {
      action: action as NetworkRuleAction,
      protocol: protocol as NetworkRuleProtocol,
      portFrom: ports.value?.from ?? null,
      portTo: ports.value?.to ?? null,
      source: sourceCidr,
      family,
      comment: comment.value,
      // Plain input rules keep the stored shape of earlier rows.
      ...(extended ? { chain, inInterface, outInterface, destination: destinationCidr } : {}),
    },
  };
}

/** Same match (comments ignored; missing chain = input, missing interfaces / destination = any). */
export function sameRule(a: NetworkFirewallRuleSpec, b: NetworkFirewallRuleSpec): boolean {
  return (
    a.action === b.action &&
    a.protocol === b.protocol &&
    a.portFrom === b.portFrom &&
    a.portTo === b.portTo &&
    a.source === b.source &&
    a.family === b.family &&
    (a.chain ?? 'input') === (b.chain ?? 'input') &&
    (a.inInterface ?? null) === (b.inInterface ?? null) &&
    (a.outInterface ?? null) === (b.outInterface ?? null) &&
    (a.destination ?? null) === (b.destination ?? null)
  );
}

/** Key order of jsonb is not the one that was written: compare independent of it. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );
}
