import { isIP } from 'node:net';

import {
  MAX_NETWORK_RULE_COMMENT_LENGTH,
  NETWORK_INTERFACE_NAME_PATTERN,
  NETWORK_RULE_COMMENT_PATTERN,
} from '../constants/network-manager.constants';

/**
 * Strict validation of everything that ends up in a host command (rules, addresses, routes, NAT, interface names).
 * Pure: every function returns the normalized value or an error message (no exceptions), so the service decides how to
 * answer. Values that pass are safe to put into a shell command unquoted (no metacharacters can pass).
 */

export type NetworkFamily = 'ipv4' | 'ipv6';
export type NetworkRuleFamily = NetworkFamily | 'both';
export type NetworkRuleAction = 'allow' | 'deny' | 'reject';
export type NetworkRuleProtocol = 'tcp' | 'udp' | 'icmp' | 'any';

export const NETWORK_RULE_ACTIONS: readonly NetworkRuleAction[] = ['allow', 'deny', 'reject'];
export const NETWORK_RULE_PROTOCOLS: readonly NetworkRuleProtocol[] = ['tcp', 'udp', 'icmp', 'any'];
export const NETWORK_RULE_FAMILIES: readonly NetworkRuleFamily[] = ['ipv4', 'ipv6', 'both'];

/** Unified firewall rule (incoming direction only). */
export interface NetworkFirewallRuleSpec {
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  /** Single port or range `from-to` (tcp / udp only); null = every port. */
  portFrom: number | null;
  portTo: number | null;
  /** Normalized source network (`a.b.c.d/n`, `x::/n`); null = any source. */
  source: string | null;
  /** Family; with a source it is the source's family. */
  family: NetworkRuleFamily;
  comment: string;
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
}

/** Normalizes a firewall rule request (see {@link NetworkFirewallRuleSpec}). */
export function normalizeFirewallRule(input: NetworkFirewallRuleInput): ValidationResult<NetworkFirewallRuleSpec> {
  const action = input.action;
  const protocol = input.protocol ?? 'tcp';

  if (typeof action !== 'string' || !(NETWORK_RULE_ACTIONS as readonly string[]).includes(action)) {
    return { error: 'action must be one of allow, deny, reject' };
  }

  if (typeof protocol !== 'string' || !(NETWORK_RULE_PROTOCOLS as readonly string[]).includes(protocol)) {
    return { error: 'protocol must be one of tcp, udp, icmp, any' };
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

  const familyRaw = input.family ?? (source ? source.family : 'both');

  if (typeof familyRaw !== 'string' || !(NETWORK_RULE_FAMILIES as readonly string[]).includes(familyRaw)) {
    return { error: 'family must be one of ipv4, ipv6, both' };
  }

  if (source && familyRaw !== source.family && familyRaw !== 'both') {
    return { error: 'family does not match the source address' };
  }

  const comment = validateRuleComment(input.comment);

  if (isValidationError(comment)) return comment;

  // A source that matches everything is "any source".
  const sourceCidr = source && source.prefixLength === 0 ? null : (source?.cidr ?? null);
  const family: NetworkRuleFamily = source ? source.family : (familyRaw as NetworkRuleFamily);

  return {
    value: {
      action: action as NetworkRuleAction,
      protocol: protocol as NetworkRuleProtocol,
      portFrom: ports.value?.from ?? null,
      portTo: ports.value?.to ?? null,
      source: sourceCidr,
      family,
      comment: comment.value,
    },
  };
}

/** Whether a rule blocks (deny / reject) traffic to one of the protected TCP ports. */
export function ruleBlocksProtectedPort(rule: NetworkFirewallRuleSpec, protectedPorts: readonly number[]): boolean {
  if (rule.action === 'allow') return false;

  if (rule.protocol !== 'tcp' && rule.protocol !== 'any') return false;

  return protectedPorts.some((port) => coversPort(rule, port));
}

/** Whether an allow rule (from any source) opens a protected port: removing it could lock Decabill out. */
export function ruleAllowsProtectedPort(rule: NetworkFirewallRuleSpec, protectedPorts: readonly number[]): boolean {
  if (rule.action !== 'allow' || rule.source !== null) return false;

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
  const v4Tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);

  if (v4Tail) {
    const [a, b, c, d] = ipv4ToBytes(v4Tail[1]);

    text = `${text.slice(0, -v4Tail[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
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
