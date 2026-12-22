import { isIP } from 'node:net';

import {
  DEFAULT_NETWORK_BOND_MIIMON,
  DEFAULT_NETWORK_BOND_MODE,
  MAX_NETWORK_BOND_MEMBERS,
  MAX_NETWORK_MTU,
  MAX_NETWORK_RULE_COMMENT_LENGTH,
  MIN_NETWORK_MTU,
  NETWORK_BOND_HASH_MODES,
  NETWORK_BOND_HASH_POLICIES,
  NETWORK_BOND_LACP_RATES,
  NETWORK_BOND_MODES,
  NETWORK_BOND_NAME_PATTERN,
  NETWORK_BOND_PRIMARY_MODES,
  NETWORK_INTERFACE_NAME_PATTERN,
  NETWORK_RULE_COMMENT_PATTERN,
  NETWORK_VLAN_NAME_PATTERN,
  type NetworkBondMode,
} from '../constants/network-manager.constants';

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

export const NETWORK_RULE_ACTIONS: readonly NetworkRuleAction[] = ['allow', 'deny', 'reject'];
export const NETWORK_RULE_PROTOCOLS: readonly NetworkRuleProtocol[] = ['tcp', 'udp', 'icmp', 'gre', 'esp', 'any'];
export const NETWORK_RULE_FAMILIES: readonly NetworkRuleFamily[] = ['ipv4', 'ipv6', 'both'];
export const NETWORK_RULE_CHAINS: readonly NetworkRuleChain[] = ['input', 'forward'];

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

/** Chain of a rule (`input` for rows stored before chains existed). */
export function ruleChain(rule: Pick<NetworkFirewallRuleSpec, 'chain'>): NetworkRuleChain {
  return rule.chain === 'forward' ? 'forward' : 'input';
}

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

/** Wildcard interface prefixes: a valid interface name start, at most 14 characters before `*` (or iptables `+`). */
const INTERFACE_WILDCARD_PATTERN = /^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,13})[*+]$/;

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

export interface NetworkCidr {
  address: string;
  prefixLength: number;
  family: NetworkFamily;
  /** `address/prefixLength`. */
  cidr: string;
}

export type ValidationResult<T> = { value: T } | { error: string };

export function isValidationError<T>(result: ValidationResult<T>): result is { error: string } {
  return 'error' in result;
}

/** IP address or CIDR (`10.0.0.0/8`, `2001:db8::/32`, a bare address gets /32 or /128). */
export function parseCidr(raw: unknown, options: { allowHostBits?: boolean } = {}): ValidationResult<NetworkCidr> {
  if (typeof raw !== 'string') {
    return { error: 'Address must be a string' };
  }

  const trimmed = raw.trim();

  if (!trimmed || trimmed.length > 64) {
    return { error: 'Address is required' };
  }

  const [address, prefix, extra] = trimmed.split('/');

  if (extra !== undefined) {
    return { error: 'Invalid network' };
  }

  const version = isIP(address);

  if (version === 0) {
    return { error: 'Invalid IP address' };
  }

  const family: NetworkFamily = version === 4 ? 'ipv4' : 'ipv6';
  const max = version === 4 ? 32 : 128;
  let prefixLength = max;

  if (prefix !== undefined) {
    if (!/^\d{1,3}$/.test(prefix)) {
      return { error: 'Invalid prefix length' };
    }

    prefixLength = Number.parseInt(prefix, 10);

    if (prefixLength > max) {
      return { error: 'Invalid prefix length' };
    }
  }

  const normalizedAddress = version === 4 ? address : address.toLowerCase();

  if (!options.allowHostBits && !hasNoHostBits(normalizedAddress, version, prefixLength)) {
    return { error: 'Network address has host bits set' };
  }

  return {
    value: {
      address: normalizedAddress,
      prefixLength,
      family,
      cidr: `${normalizedAddress}/${prefixLength}`,
    },
  };
}

export function parseIpAddress(raw: unknown): ValidationResult<{ address: string; family: NetworkFamily }> {
  if (typeof raw !== 'string') {
    return { error: 'Address must be a string' };
  }

  const trimmed = raw.trim();
  const version = isIP(trimmed);

  if (version === 0) {
    return { error: 'Invalid IP address' };
  }

  return {
    value: { address: version === 4 ? trimmed : trimmed.toLowerCase(), family: version === 4 ? 'ipv4' : 'ipv6' },
  };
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

function isBlank(value: unknown): boolean {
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

export interface NetworkRouteSpec {
  /** Destination network (the default route cannot be managed). */
  destination: string;
  gateway: string | null;
  interface: string | null;
  metric: number | null;
  family: NetworkFamily;
}

export function normalizeRoute(input: {
  destination?: unknown;
  gateway?: unknown;
  interface?: unknown;
  metric?: unknown;
}): ValidationResult<NetworkRouteSpec> {
  const destination = parseCidr(input.destination);

  if (isValidationError(destination)) return destination;

  if (destination.value.prefixLength === 0) {
    return { error: 'The default route cannot be changed' };
  }

  let gateway: string | null = null;

  if (typeof input.gateway === 'string' && input.gateway.trim()) {
    const parsed = parseIpAddress(input.gateway);

    if (isValidationError(parsed)) return parsed;

    if (parsed.value.family !== destination.value.family) {
      return { error: 'Gateway and destination must be of the same family' };
    }

    gateway = parsed.value.address;
  }

  let iface: string | null = null;

  if (typeof input.interface === 'string' && input.interface.trim()) {
    const parsed = validateInterfaceName(input.interface);

    if (isValidationError(parsed)) return parsed;

    iface = parsed.value;
  }

  if (!gateway && !iface) {
    return { error: 'A route needs a gateway or an interface' };
  }

  let metric: number | null = null;

  if (input.metric !== undefined && input.metric !== null && input.metric !== '') {
    const value = typeof input.metric === 'string' ? Number(input.metric) : input.metric;

    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4_294_967_295) {
      return { error: 'Invalid metric' };
    }

    metric = value;
  }

  return {
    value: { destination: destination.value.cidr, gateway, interface: iface, metric, family: destination.value.family },
  };
}

export interface NetworkAddressSpec {
  interface: string;
  /** Address with prefix (`203.0.113.10/32`). */
  address: string;
  family: NetworkFamily;
}

export function normalizeAddress(input: {
  interface?: unknown;
  address?: unknown;
}): ValidationResult<NetworkAddressSpec> {
  const iface = validateInterfaceName(input.interface);

  if (isValidationError(iface)) return iface;

  if (iface.value === 'lo') {
    return { error: 'Addresses on the loopback interface cannot be managed' };
  }

  const address = parseCidr(input.address, { allowHostBits: true });

  if (isValidationError(address)) return address;

  if (address.value.address === '0.0.0.0' || address.value.address === '::') {
    return { error: 'Invalid IP address' };
  }

  return { value: { interface: iface.value, address: address.value.cidr, family: address.value.family } };
}

export interface NetworkMasqueradeSpec {
  /** Egress interface. */
  interface: string;
  /** Source network translated to the interface address. */
  source: string;
  family: NetworkFamily;
}

export function normalizeMasquerade(input: {
  interface?: unknown;
  source?: unknown;
}): ValidationResult<NetworkMasqueradeSpec> {
  const iface = validateInterfaceName(input.interface);

  if (isValidationError(iface)) return iface;

  const source = parseCidr(input.source);

  if (isValidationError(source)) return source;

  return { value: { interface: iface.value, source: source.value.cidr, family: source.value.family } };
}

export type NetworkBondLacpRate = (typeof NETWORK_BOND_LACP_RATES)[number];
export type NetworkBondHashPolicy = (typeof NETWORK_BOND_HASH_POLICIES)[number];

/** Bond created by Decabill (network.conf line `bond`). */
export interface NetworkBondSpec {
  name: string;
  mode: NetworkBondMode;
  /** Member interfaces (at least one, in order). */
  members: string[];
  /** MII link monitoring interval in ms (0 = off). */
  miimon: number;
  /** Preferred member (active-backup, balance-tlb, balance-alb only). */
  primary: string | null;
  /** LACP rate (802.3ad only; null = kernel default `slow`). */
  lacpRate: NetworkBondLacpRate | null;
  /** Transmit hash policy (balance-xor, 802.3ad, balance-tlb only; null = kernel default `layer2`). */
  xmitHashPolicy: NetworkBondHashPolicy | null;
  mtu: number | null;
}

/** VLAN created by Decabill (network.conf line `vlan`). */
export interface NetworkVlanSpec {
  name: string;
  /** Ethernet-type interface carrying the tagged frames (physical, bond, gretap / VXLAN tunnel, ...). */
  parent: string;
  vlanId: number;
  mtu: number | null;
}

export interface NetworkBondInput {
  name?: unknown;
  mode?: unknown;
  members?: unknown;
  miimon?: unknown;
  primary?: unknown;
  lacpRate?: unknown;
  xmitHashPolicy?: unknown;
  mtu?: unknown;
}

export interface NetworkVlanInput {
  name?: unknown;
  parent?: unknown;
  vlanId?: unknown;
  mtu?: unknown;
}

function optionalInteger(raw: unknown, min: number, max: number, message: string): ValidationResult<number | null> {
  if (isBlank(raw)) return { value: null };

  const value = typeof raw === 'string' && /^\d{1,6}$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : raw;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    return { error: message };
  }

  return { value };
}

export function validateMtu(raw: unknown): ValidationResult<number | null> {
  return optionalInteger(
    raw,
    MIN_NETWORK_MTU,
    MAX_NETWORK_MTU,
    `MTU must be between ${MIN_NETWORK_MTU} and ${MAX_NETWORK_MTU}`,
  );
}

/** Bond name: lower-case letters, digits, `_` and `-`, starting with a letter, at most 15 characters (`bond0`). */
export function validateBondName(raw: unknown): ValidationResult<string> {
  const name = typeof raw === 'string' ? raw.trim() : '';

  return NETWORK_BOND_NAME_PATTERN.test(name)
    ? { value: name }
    : { error: 'Bond names use lower-case letters, digits, _ and - (at most 15 characters, starting with a letter)' };
}

/**
 * Normalizes a bond request: mode (default active-backup), 1 to 8 distinct members, miimon (default 100), and the
 * mode-dependent options (primary member, LACP rate, transmit hash policy), which are refused for other modes.
 */
export function normalizeBond(input: NetworkBondInput): ValidationResult<NetworkBondSpec> {
  const name = validateBondName(input.name);

  if (isValidationError(name)) return name;

  const modeRaw = isBlank(input.mode) ? DEFAULT_NETWORK_BOND_MODE : input.mode;

  if (typeof modeRaw !== 'string' || !(NETWORK_BOND_MODES as readonly string[]).includes(modeRaw)) {
    return { error: `mode must be one of ${NETWORK_BOND_MODES.join(', ')}` };
  }

  const mode = modeRaw as NetworkBondMode;

  if (!Array.isArray(input.members) || input.members.length === 0) {
    return { error: 'A bond needs at least one member' };
  }

  if (input.members.length > MAX_NETWORK_BOND_MEMBERS) {
    return { error: `A bond has at most ${MAX_NETWORK_BOND_MEMBERS} members` };
  }

  const members: string[] = [];

  for (const raw of input.members) {
    const member = validateInterfaceName(raw);

    if (isValidationError(member)) return member;

    if (member.value === name.value) return { error: 'A bond cannot be its own member' };

    if (member.value === 'lo') return { error: 'The loopback interface cannot join a bond' };

    if (members.includes(member.value)) return { error: `${member.value} is listed twice` };

    members.push(member.value);
  }

  const miimon = optionalInteger(input.miimon, 0, 10_000, 'miimon must be between 0 and 10000 ms');

  if (isValidationError(miimon)) return miimon;

  let primary: string | null = null;

  if (!isBlank(input.primary)) {
    if (!NETWORK_BOND_PRIMARY_MODES.includes(mode)) {
      return { error: `A primary member needs the mode ${NETWORK_BOND_PRIMARY_MODES.join(', ')}` };
    }

    const parsed = validateInterfaceName(input.primary);

    if (isValidationError(parsed)) return parsed;

    if (!members.includes(parsed.value)) return { error: 'The primary member must be one of the members' };

    primary = parsed.value;
  }

  let lacpRate: NetworkBondLacpRate | null = null;

  if (!isBlank(input.lacpRate)) {
    if (mode !== '802.3ad') return { error: 'The LACP rate needs the mode 802.3ad' };

    if (
      typeof input.lacpRate !== 'string' ||
      !(NETWORK_BOND_LACP_RATES as readonly string[]).includes(input.lacpRate)
    ) {
      return { error: 'lacpRate must be slow or fast' };
    }

    lacpRate = input.lacpRate as NetworkBondLacpRate;
  }

  let xmitHashPolicy: NetworkBondHashPolicy | null = null;

  if (!isBlank(input.xmitHashPolicy)) {
    if (!NETWORK_BOND_HASH_MODES.includes(mode)) {
      return { error: `A transmit hash policy needs the mode ${NETWORK_BOND_HASH_MODES.join(', ')}` };
    }

    if (
      typeof input.xmitHashPolicy !== 'string' ||
      !(NETWORK_BOND_HASH_POLICIES as readonly string[]).includes(input.xmitHashPolicy)
    ) {
      return { error: `xmitHashPolicy must be one of ${NETWORK_BOND_HASH_POLICIES.join(', ')}` };
    }

    xmitHashPolicy = input.xmitHashPolicy as NetworkBondHashPolicy;
  }

  const mtu = validateMtu(input.mtu);

  if (isValidationError(mtu)) return mtu;

  return {
    value: {
      name: name.value,
      mode,
      members,
      miimon: miimon.value ?? DEFAULT_NETWORK_BOND_MIIMON,
      primary,
      lacpRate,
      xmitHashPolicy,
      mtu: mtu.value,
    },
  };
}

/** Normalizes a VLAN request: parent interface, id 1..4094, name (default `<parent>.<id>`, at most 15 characters). */
export function normalizeVlan(input: NetworkVlanInput): ValidationResult<NetworkVlanSpec> {
  const parent = validateInterfaceName(input.parent);

  if (isValidationError(parent)) return parent;

  if (parent.value === 'lo') return { error: 'VLAN tagging needs an Ethernet-type interface' };

  const vlanId = optionalInteger(input.vlanId, 1, 4094, 'The VLAN id must be between 1 and 4094');

  if (isValidationError(vlanId)) return vlanId;

  if (vlanId.value === null) return { error: 'The VLAN id must be between 1 and 4094' };

  let name = `${parent.value}.${vlanId.value}`;

  if (!isBlank(input.name)) {
    name = typeof input.name === 'string' ? input.name.trim() : '';
  } else if (name.length > 15) {
    return { error: `The name ${name} is longer than 15 characters: choose a shorter name` };
  }

  if (!NETWORK_VLAN_NAME_PATTERN.test(name) || name === parent.value) {
    return { error: 'VLAN names use letters, digits, _, . and - (at most 15 characters)' };
  }

  const mtu = validateMtu(input.mtu);

  if (isValidationError(mtu)) return mtu;

  return { value: { name, parent: parent.value, vlanId: vlanId.value, mtu: mtu.value } };
}

function hasNoHostBits(address: string, version: number, prefixLength: number): boolean {
  const bytes = version === 4 ? ipv4ToBytes(address) : ipv6ToBytes(address);

  if (!bytes) return false;

  for (let bit = prefixLength; bit < bytes.length * 8; bit++) {
    if ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1) return false;
  }

  return true;
}

function ipv4ToBytes(address: string): number[] {
  return address.split('.').map((part) => Number.parseInt(part, 10));
}

/** IPv6 (incl. `::` compression and an embedded IPv4 tail) as 16 bytes; null when unparsable. */
export function ipv6ToBytes(address: string): number[] | null {
  let text = address.split('%')[0];
  // Embedded IPv4 tail (`::ffff:192.0.2.1`): parsed linearly after the last colon (no backtracking regex on input).
  const tailStart = text.lastIndexOf(':') + 1;
  const v4Parts = text.slice(tailStart).split('.');

  if (v4Parts.length === 4 && v4Parts.every((part) => /^\d{1,3}$/.test(part))) {
    const [a, b, c, d] = v4Parts.map((part) => Number.parseInt(part, 10));

    text = `${text.slice(0, tailStart)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = text.split('::');

  if (halves.length > 2) return null;

  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;

  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;

  const groups = [...head, ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => '0'), ...tail];

  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return null;

  return groups.flatMap((group) => {
    const value = Number.parseInt(group, 16);

    return [value >> 8, value & 0xff];
  });
}
