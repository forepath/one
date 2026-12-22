import { isIP } from 'node:net';

import {
  isValidationError,
  ipv6ToBytes,
  parseCidr,
  parseIpAddress,
  parsePortRange,
  type NetworkCidr,
  type NetworkFamily,
  type ValidationResult,
} from '../../network-manager/utils/network-manager-validation.utils';
import {
  INTERCONNECT_ASN_MAX,
  INTERCONNECT_ASN_MIN,
  INTERCONNECT_GRE_KEY_MAX,
  INTERCONNECT_GRE_KEY_MIN,
  INTERCONNECT_INTERFACE_NAME_PATTERN,
  INTERCONNECT_MAX_METRIC,
  INTERCONNECT_MAX_MTU,
  INTERCONNECT_MIN_MTU,
  INTERCONNECT_NAME_PATTERN,
  INTERCONNECT_POLICY_ACTIONS,
  INTERCONNECT_POLICY_ENDPOINT_KINDS,
  INTERCONNECT_POLICY_PROTOCOLS,
  INTERCONNECT_TEXT_PATTERN,
  INTERCONNECT_UNENCRYPTED_TRANSPORTS,
  INTERCONNECT_VNI_MAX,
  INTERCONNECT_VNI_MIN,
  MAX_INTERCONNECT_BGP_PASSWORD_LENGTH,
  MAX_INTERCONNECT_DESCRIPTION_LENGTH,
  MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH,
  MAX_INTERCONNECT_MEMBER_NAME_LENGTH,
  MAX_INTERCONNECT_NETWORK_NAME_LENGTH,
  MAX_INTERCONNECT_PEERING_PREFIXES,
  MAX_INTERCONNECT_POLICY_COMMENT_LENGTH,
  MAX_INTERCONNECT_POLICY_RULES,
  type InterconnectPolicyAction,
  type InterconnectPolicyEndpointKind,
  type InterconnectPolicyProtocol,
  type InterconnectTransport,
} from '../constants/interconnect.constants';

/**
 * Strict validation of everything Interconnect stores or puts on a host (names, overlay ranges, announced prefixes,
 * keys, ASNs, ports, policy rules). Pure: every function returns the normalized value or an error message (no
 * exceptions), like the Network Manager validation it builds on. Values that pass are safe in a shell word.
 */

export { isValidationError, parseCidr, parseIpAddress, type NetworkCidr, type ValidationResult };

// ---- address arithmetic ----

export interface CidrRange {
  family: NetworkFamily;
  /** First and last address of the network (inclusive). */
  start: bigint;
  end: bigint;
  prefixLength: number;
  /** Normalized network (`a.b.c.0/24`). */
  cidr: string;
}

const FAMILY_BITS: Readonly<Record<NetworkFamily, number>> = { ipv4: 32, ipv6: 128 };

/** Address as integer; null when not an IP address. */
export function addressToBigInt(address: string): { family: NetworkFamily; value: bigint } | null {
  const trimmed = address.trim();
  const version = isIP(trimmed);

  if (version === 4) {
    const value = trimmed
      .split('.')
      .reduce((acc, part) => (acc << BigInt(8)) | BigInt(Number.parseInt(part, 10)), BigInt(0));

    return { family: 'ipv4', value };
  }

  if (version === 6) {
    const bytes = ipv6ToBytes(trimmed.toLowerCase());

    if (!bytes) return null;

    return { family: 'ipv6', value: bytes.reduce((acc, byte) => (acc << BigInt(8)) | BigInt(byte), BigInt(0)) };
  }

  return null;
}

/** Integer as address text (IPv6 in RFC 5952 form: lowercase, longest zero run compressed). */
export function bigIntToAddress(value: bigint, family: NetworkFamily): string {
  if (family === 'ipv4') {
    return [BigInt(24), BigInt(16), BigInt(8), BigInt(0)]
      .map((shift) => ((value >> shift) & BigInt(0xff)).toString())
      .join('.');
  }

  const groups = Array.from({ length: 8 }, (_, index) => Number((value >> BigInt((7 - index) * 16)) & BigInt(0xffff)));
  let bestStart = -1;
  let bestLength = 0;

  for (let index = 0; index < 8; ) {
    if (groups[index] !== 0) {
      index++;
      continue;
    }

    let end = index;

    while (end < 8 && groups[end] === 0) end++;

    if (end - index > bestLength && end - index >= 2) {
      bestStart = index;
      bestLength = end - index;
    }

    index = end;
  }

  const hex = groups.map((group) => group.toString(16));

  if (bestStart < 0) return hex.join(':');

  const head = hex.slice(0, bestStart).join(':');
  const tail = hex.slice(bestStart + bestLength).join(':');

  return `${head}::${tail}`;
}

/** Network range of a CIDR or bare address (host bits are ignored); null when unparsable. */
export function cidrRange(raw: string): CidrRange | null {
  const parsed = parseCidr(raw, { allowHostBits: true });

  if (isValidationError(parsed)) return null;

  const address = addressToBigInt(parsed.value.address);

  if (!address) return null;

  const bits = FAMILY_BITS[address.family];
  const hostBits = BigInt(bits - parsed.value.prefixLength);
  const mask = ((BigInt(1) << BigInt(bits)) - BigInt(1)) ^ ((BigInt(1) << hostBits) - BigInt(1));
  const start = address.value & mask;
  const end = start | ((BigInt(1) << hostBits) - BigInt(1));

  return {
    family: address.family,
    start,
    end,
    prefixLength: parsed.value.prefixLength,
    cidr: `${bigIntToAddress(start, address.family)}/${parsed.value.prefixLength}`,
  };
}

export function cidrsOverlap(a: string, b: string): boolean {
  const left = cidrRange(a);
  const right = cidrRange(b);

  if (!left || !right || left.family !== right.family) return false;

  return left.start <= right.end && right.start <= left.end;
}

/** Whether `inner` (network or address) lies completely inside `outer`. */
export function cidrContains(outer: string, inner: string): boolean {
  const container = cidrRange(outer);
  const contained = cidrRange(inner);

  if (!container || !contained || container.family !== contained.family) return false;

  return contained.start >= container.start && contained.end <= container.end;
}

export function cidrFamily(raw: string): NetworkFamily | null {
  return cidrRange(raw)?.family ?? null;
}

// ---- reserved ranges ----

/** Ranges that can never be an overlay, an announced subnet or a peering prefix. */
export const INTERCONNECT_RESERVED_RANGES: readonly { cidr: string; label: string }[] = [
  { cidr: '0.0.0.0/8', label: 'this network' },
  { cidr: '127.0.0.0/8', label: 'loopback' },
  { cidr: '169.254.0.0/16', label: 'link-local' },
  { cidr: '224.0.0.0/4', label: 'multicast' },
  { cidr: '240.0.0.0/4', label: 'reserved' },
  { cidr: '::/8', label: 'loopback / unspecified / IPv4-mapped' },
  { cidr: 'fe80::/10', label: 'link-local' },
  { cidr: 'ff00::/8', label: 'multicast' },
];

/** Shared address space (RFC 6598): fine as overlay unless a host uses it as underlay. */
export const INTERCONNECT_CGNAT_RANGE = '100.64.0.0/10';

/** Label of the reserved range the network overlaps (or null). */
export function reservedRangeOf(cidr: string): string | null {
  const match = INTERCONNECT_RESERVED_RANGES.find((range) => cidrsOverlap(range.cidr, cidr));

  return match?.label ?? null;
}

// ---- names and texts ----

function validateName(raw: unknown, max: number, label: string): ValidationResult<string> {
  if (typeof raw !== 'string') return { error: `${label} must be a string` };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (!value) return { error: `${label} is required` };

  if (value.length > max) return { error: `${label} must be at most ${max} characters` };

  if (!INTERCONNECT_NAME_PATTERN.test(value)) return { error: `${label} contains unsupported characters` };

  return { value };
}

export function validateNetworkName(raw: unknown): ValidationResult<string> {
  return validateName(raw, MAX_INTERCONNECT_NETWORK_NAME_LENGTH, 'Name');
}

export function validateMemberName(raw: unknown): ValidationResult<string> {
  return validateName(raw, MAX_INTERCONNECT_MEMBER_NAME_LENGTH, 'Name');
}

/** Free text (descriptions); empty allowed. */
export function validateDescription(raw: unknown, max = MAX_INTERCONNECT_DESCRIPTION_LENGTH): ValidationResult<string> {
  if (raw === undefined || raw === null) return { value: '' };

  if (typeof raw !== 'string') return { error: 'Description must be a string' };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (value.length > max) return { error: `Description must be at most ${max} characters` };

  if (!INTERCONNECT_TEXT_PATTERN.test(value)) return { error: 'Description contains unsupported characters' };

  return { value };
}

/** Policy rule / BGP peer comments (same character set as Network Manager rule comments). */
export function validateComment(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) return { value: '' };

  if (typeof raw !== 'string') return { error: 'Comment must be a string' };

  const value = raw.trim().replace(/\s+/g, ' ');

  if (value.length > MAX_INTERCONNECT_POLICY_COMMENT_LENGTH) {
    return { error: `Comment must be at most ${MAX_INTERCONNECT_POLICY_COMMENT_LENGTH} characters` };
  }

  if (value && !INTERCONNECT_NAME_PATTERN.test(value)) return { error: 'Comment contains unsupported characters' };

  return { value };
}

// ---- overlay ranges ----

/** Overlay network of a network (IPv4 /16 to /29, IPv6 /48 to /64), outside every reserved range. */
export function validateOverlayCidr(raw: unknown, family: NetworkFamily = 'ipv4'): ValidationResult<NetworkCidr> {
  const parsed = parseCidr(raw);

  if (isValidationError(parsed)) return parsed;

  if (parsed.value.family !== family) {
    return { error: family === 'ipv4' ? 'An IPv4 network is required' : 'An IPv6 network is required' };
  }

  const [min, max] = family === 'ipv4' ? [16, 29] : [48, 64];

  if (parsed.value.prefixLength < min || parsed.value.prefixLength > max) {
    return { error: `Prefix length must be between /${min} and /${max}` };
  }

  const reserved = reservedRangeOf(parsed.value.cidr);

  if (reserved) return { error: `The network overlaps a reserved range (${reserved})` };

  return parsed;
}

export type OverlayConflictKind = 'host_address' | 'host_route' | 'network' | 'underlay';

export interface OverlayConflict {
  kind: OverlayConflictKind;
  /** The conflicting range. */
  cidr: string;
  /** Network id (kind `network`) or interface / host label. */
  ref: string | null;
}

/**
 * Conflicts of an overlay (or announced) range with what the member hosts already use (addresses and routes from the
 * Network Manager detection), with the underlay addresses of the links and with other networks of the same customer.
 * Default routes are ignored. CGNAT (100.64.0.0/10) is fine unless one of these uses it.
 */
export function findOverlayConflicts(
  cidr: string,
  context: {
    hostAddresses?: readonly { cidr: string; ref?: string | null }[];
    hostRoutes?: readonly { cidr: string; ref?: string | null }[];
    underlayAddresses?: readonly string[];
    networks?: readonly { id: string; cidr: string | null }[];
    /** Network being edited (its own range is no conflict). */
    excludeNetworkId?: string;
  },
): OverlayConflict[] {
  const conflicts: OverlayConflict[] = [];

  for (const address of context.hostAddresses ?? []) {
    if (cidrsOverlap(cidr, address.cidr)) {
      conflicts.push({ kind: 'host_address', cidr: address.cidr, ref: address.ref ?? null });
    }
  }

  for (const route of context.hostRoutes ?? []) {
    const range = cidrRange(route.cidr);

    if (!range || range.prefixLength === 0) continue;

    if (cidrsOverlap(cidr, route.cidr)) {
      conflicts.push({ kind: 'host_route', cidr: range.cidr, ref: route.ref ?? null });
    }
  }

  for (const address of context.underlayAddresses ?? []) {
    if (cidrsOverlap(cidr, address)) {
      conflicts.push({ kind: 'underlay', cidr: address, ref: null });
    }
  }

  for (const network of context.networks ?? []) {
    if (!network.cidr || network.id === context.excludeNetworkId) continue;

    if (cidrsOverlap(cidr, network.cidr)) {
      conflicts.push({ kind: 'network', cidr: network.cidr, ref: network.id });
    }
  }

  return conflicts;
}

// ---- announced subnets and peering prefixes ----

/**
 * Subnet a member announces (or a peering prefix): a network without host bits, never a default route, never a
 * reserved range, never overlapping the overlay of one of the customer's networks (they are routed by the mesh).
 */
export function validateAnnouncedPrefix(
  raw: unknown,
  context: { overlayCidrs?: readonly string[] } = {},
): ValidationResult<NetworkCidr> {
  const parsed = parseCidr(raw);

  if (isValidationError(parsed)) return parsed;

  if (parsed.value.prefixLength === 0) return { error: 'The default route cannot be announced' };

  const reserved = reservedRangeOf(parsed.value.cidr);

  if (reserved) return { error: `The prefix overlaps a reserved range (${reserved})` };

  const overlay = (context.overlayCidrs ?? []).find((overlayCidr) => cidrsOverlap(overlayCidr, parsed.value.cidr));

  if (overlay) return { error: `The prefix overlaps the network range ${overlay}` };

  return parsed;
}

/**
 * Private address space a peering prefix must lie in: RFC 1918, shared address space (RFC 6598) and IPv6 unique local
 * addresses. A peering partner can never route public ranges (or the other side's underlay) into a network.
 */
export const INTERCONNECT_PEERING_PRIVATE_RANGES: readonly string[] = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  'fc00::/7',
];

/** Shortest peering prefix per family (no /0 to /7 aggregates). */
export const INTERCONNECT_PEERING_MIN_PREFIX_LENGTH: Readonly<Record<NetworkFamily, number>> = {
  ipv4: 8,
  ipv6: 32,
};

/** Whether `cidr` lies completely inside {@link INTERCONNECT_PEERING_PRIVATE_RANGES}. */
export function isPrivatePeeringPrefix(cidr: string): boolean {
  return INTERCONNECT_PEERING_PRIVATE_RANGES.some((range) => cidrContains(range, cidr));
}

/** First of `protectedPrefixes` the prefix overlaps (or null). */
export function overlappingPrefix(cidr: string, protectedPrefixes: readonly string[]): string | null {
  return protectedPrefixes.find((entry) => cidrsOverlap(entry, cidr)) ?? null;
}

/**
 * Prefixes one peering side lets the other side reach: each one valid ({@link validateAnnouncedPrefix} without the
 * overlay rule), inside private address space ({@link INTERCONNECT_PEERING_PRIVATE_RANGES}, at least /8 or /32) and
 * inside one of `within` (the side's overlay and announced subnets). Deduplicated, capped.
 */
export function normalizePeeringPrefixes(
  raw: unknown,
  context: { within: readonly string[] },
): ValidationResult<string[]> {
  if (!Array.isArray(raw)) return { error: 'Prefixes must be a list' };

  if (raw.length > MAX_INTERCONNECT_PEERING_PREFIXES) {
    return { error: `At most ${MAX_INTERCONNECT_PEERING_PREFIXES} prefixes are allowed` };
  }

  const result: string[] = [];

  for (const entry of raw) {
    const parsed = validateAnnouncedPrefix(entry);

    if (isValidationError(parsed)) return parsed;

    if (parsed.value.prefixLength < INTERCONNECT_PEERING_MIN_PREFIX_LENGTH[parsed.value.family]) {
      return {
        error: `The prefix ${parsed.value.cidr} is too large (at least /${INTERCONNECT_PEERING_MIN_PREFIX_LENGTH[parsed.value.family]})`,
      };
    }

    if (!isPrivatePeeringPrefix(parsed.value.cidr)) {
      return { error: `The prefix ${parsed.value.cidr} is not in private address space` };
    }

    if (!context.within.some((container) => cidrContains(container, parsed.value.cidr))) {
      return { error: `The prefix ${parsed.value.cidr} is not part of the network` };
    }

    if (!result.includes(parsed.value.cidr)) result.push(parsed.value.cidr);
  }

  return { value: result };
}

/** Route metric of an announced subnet. */
export function validateMetric(raw: unknown, fallback: number): ValidationResult<number> {
  if (raw === undefined || raw === null || raw === '') return { value: fallback };

  const value = typeof raw === 'string' && /^\d{1,5}$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : raw;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > INTERCONNECT_MAX_METRIC) {
    return { error: `Metric must be between 0 and ${INTERCONNECT_MAX_METRIC}` };
  }

  return { value };
}

// ---- keys, ids, numbers ----

/** WireGuard key (public key or PSK): base64 of exactly 32 bytes (44 characters, one `=`), never all zero. */
export function validateWireguardKey(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') return { error: 'Key must be a string' };

  const value = raw.trim();

  if (!/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(value)) return { error: 'Invalid WireGuard key' };

  const bytes = Buffer.from(value, 'base64');

  if (bytes.length !== 32 || bytes.every((byte) => byte === 0)) return { error: 'Invalid WireGuard key' };

  return { value };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_PATTERN.test(raw);
}

function toInteger(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : null;

  if (typeof raw === 'string' && /^\d{1,16}$/.test(raw.trim())) return Number.parseInt(raw.trim(), 10);

  return null;
}

/** AS number inside the range (default: private 4-byte ASNs). */
export function validateAsn(
  raw: unknown,
  range: { min: number; max: number } = { min: INTERCONNECT_ASN_MIN, max: INTERCONNECT_ASN_MAX },
): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < range.min || value > range.max) {
    return { error: `ASN must be between ${range.min} and ${range.max}` };
  }

  return { value };
}

/** UDP port inside the configured link port range. */
export function validatePortInRange(raw: unknown, range: { start: number; end: number }): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < range.start || value > range.end || value < 1 || value > 65535) {
    return { error: `Port must be between ${range.start} and ${range.end}` };
  }

  return { value };
}

export function validateListenPort(raw: unknown): ValidationResult<number | null> {
  if (raw === undefined || raw === null || raw === '') return { value: null };

  return validatePortInRange(raw, { start: 1, end: 65535 });
}

export function validateMtu(raw: unknown): ValidationResult<number | null> {
  if (raw === undefined || raw === null || raw === '') return { value: null };

  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_MIN_MTU || value > INTERCONNECT_MAX_MTU) {
    return { error: `MTU must be between ${INTERCONNECT_MIN_MTU} and ${INTERCONNECT_MAX_MTU}` };
  }

  return { value };
}

export function validateVni(raw: unknown): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_VNI_MIN || value > INTERCONNECT_VNI_MAX) {
    return { error: `VNI must be between ${INTERCONNECT_VNI_MIN} and ${INTERCONNECT_VNI_MAX}` };
  }

  return { value };
}

export function validateGreKey(raw: unknown): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_GRE_KEY_MIN || value > INTERCONNECT_GRE_KEY_MAX) {
    return { error: 'Invalid GRE key' };
  }

  return { value };
}

/** OSPF area as dotted quad (`0.0.0.0`) or number (normalized to the dotted quad). */
export function validateOspfArea(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null || raw === '') return { value: '0.0.0.0' };

  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d{1,10}$/.test(raw.trim()))) {
    const value = toInteger(raw);

    if (value === null || value > 4_294_967_295) return { error: 'Invalid OSPF area' };

    return { value: bigIntToAddress(BigInt(value), 'ipv4') };
  }

  if (typeof raw === 'string' && isIP(raw.trim()) === 4) return { value: raw.trim() };

  return { error: 'Invalid OSPF area' };
}

/** Mesh interface name (`dic-<8 hex>`). */
export function validateInterconnectInterfaceName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string' || !INTERCONNECT_INTERFACE_NAME_PATTERN.test(raw)) {
    return { error: 'Invalid interface name' };
  }

  return { value: raw };
}

/**
 * Endpoint of an external member or underlay endpoint: an IP address or a DNS host name (letters, digits, hyphens,
 * dots). Lowercased; never contains shell or config metacharacters.
 */
export function validateEndpointHost(raw: unknown): ValidationResult<string | null> {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { value: null };

  if (typeof raw !== 'string') return { error: 'Endpoint must be a string' };

  const value = raw.trim().toLowerCase();
  const version = isIP(value);

  if (version !== 0) {
    const address = addressToBigInt(value);
    const reserved = address ? reservedRangeOf(value) : 'invalid';

    if (reserved) return { error: 'The endpoint address is not routable' };

    return { value };
  }

  if (value.length > MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH) return { error: 'Endpoint is too long' };

  const labels = value.replace(/\.$/, '').split('.');

  if (
    labels.length < 2 ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    /^\d+$/.test(labels[labels.length - 1])
  ) {
    return { error: 'Invalid endpoint host name' };
  }

  return { value: labels.join('.') };
}

/** BGP neighbor address (unicast, not reserved). */
export function validateBgpPeerAddress(raw: unknown): ValidationResult<{ address: string; family: NetworkFamily }> {
  const parsed = parseIpAddress(raw);

  if (isValidationError(parsed)) return parsed;

  if (reservedRangeOf(parsed.value.address)) return { error: 'The neighbor address is not routable' };

  return parsed;
}

/** BGP MD5 password (transit-only): printable without whitespace or quotes (ends up in frr.conf). */
export function validateBgpPassword(raw: unknown): ValidationResult<string | null> {
  if (raw === undefined || raw === null || raw === '') return { value: null };

  if (typeof raw !== 'string' || !/^[A-Za-z0-9!#%+,\-./:=@^_~]+$/.test(raw)) {
    return { error: 'The password may only contain letters, digits and !#%+,-./:=@^_~' };
  }

  if (raw.length > MAX_INTERCONNECT_BGP_PASSWORD_LENGTH) {
    return { error: `The password must be at most ${MAX_INTERCONNECT_BGP_PASSWORD_LENGTH} characters` };
  }

  return { value: raw };
}

export function isUnencryptedTransport(transport: InterconnectTransport): boolean {
  return INTERCONNECT_UNENCRYPTED_TRANSPORTS.includes(transport);
}

// ---- policy rules ----

export interface InterconnectPolicyRuleSpec {
  action: InterconnectPolicyAction;
  protocol: InterconnectPolicyProtocol;
  portFrom: number | null;
  portTo: number | null;
  sourceKind: InterconnectPolicyEndpointKind;
  /** Member id, subnet id or normalized CIDR; null for `any`. */
  sourceRef: string | null;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string | null;
  comment: string;
}

export interface InterconnectPolicyRuleInput {
  action?: unknown;
  protocol?: unknown;
  port?: unknown;
  sourceKind?: unknown;
  sourceRef?: unknown;
  destinationKind?: unknown;
  destinationRef?: unknown;
  comment?: unknown;
}

function normalizeEndpoint(
  kindRaw: unknown,
  refRaw: unknown,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
  label: string,
): ValidationResult<{ kind: InterconnectPolicyEndpointKind; ref: string | null }> {
  const kind = kindRaw ?? 'any';

  if (typeof kind !== 'string' || !(INTERCONNECT_POLICY_ENDPOINT_KINDS as readonly string[]).includes(kind)) {
    return { error: `${label} kind must be one of any, member, subnet, cidr` };
  }

  switch (kind) {
    case 'any':
      return { value: { kind: 'any', ref: null } };
    case 'member':
      return isUuid(refRaw) && context.memberIds.has(refRaw)
        ? { value: { kind: 'member', ref: refRaw } }
        : { error: `${label} member is not part of the network` };
    case 'subnet':
      return isUuid(refRaw) && context.subnetIds.has(refRaw)
        ? { value: { kind: 'subnet', ref: refRaw } }
        : { error: `${label} subnet is not part of the network` };

    default: {
      const parsed = parseCidr(refRaw);

      if (isValidationError(parsed)) return parsed;

      return parsed.value.prefixLength === 0
        ? { value: { kind: 'any', ref: null } }
        : { value: { kind: 'cidr', ref: parsed.value.cidr } };
    }
  }
}

/** One ordered policy rule (members and subnets must belong to the network). */
export function normalizePolicyRule(
  input: InterconnectPolicyRuleInput,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): ValidationResult<InterconnectPolicyRuleSpec> {
  const action = input.action;
  const protocol = input.protocol ?? 'any';

  if (typeof action !== 'string' || !(INTERCONNECT_POLICY_ACTIONS as readonly string[]).includes(action)) {
    return { error: 'action must be one of allow, deny' };
  }

  if (typeof protocol !== 'string' || !(INTERCONNECT_POLICY_PROTOCOLS as readonly string[]).includes(protocol)) {
    return { error: 'protocol must be one of any, tcp, udp, icmp' };
  }

  const ports = parsePortRange(input.port);

  if (isValidationError(ports)) return ports;

  if (ports.value && protocol !== 'tcp' && protocol !== 'udp') {
    return { error: 'Ports need the protocol tcp or udp' };
  }

  const source = normalizeEndpoint(input.sourceKind, input.sourceRef, context, 'Source');

  if (isValidationError(source)) return source;

  const destination = normalizeEndpoint(input.destinationKind, input.destinationRef, context, 'Destination');

  if (isValidationError(destination)) return destination;

  const comment = validateComment(input.comment);

  if (isValidationError(comment)) return comment;

  return {
    value: {
      action: action as InterconnectPolicyAction,
      protocol: protocol as InterconnectPolicyProtocol,
      portFrom: ports.value?.from ?? null,
      portTo: ports.value?.to ?? null,
      sourceKind: source.value.kind,
      sourceRef: source.value.ref,
      destinationKind: destination.value.kind,
      destinationRef: destination.value.ref,
      comment: comment.value,
    },
  };
}

/** The whole ordered policy of a network (replace semantics). */
export function normalizePolicyRules(
  input: unknown,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): ValidationResult<InterconnectPolicyRuleSpec[]> {
  if (!Array.isArray(input)) return { error: 'Rules must be a list' };

  if (input.length > MAX_INTERCONNECT_POLICY_RULES) {
    return { error: `At most ${MAX_INTERCONNECT_POLICY_RULES} rules are allowed` };
  }

  const rules: InterconnectPolicyRuleSpec[] = [];

  for (const [index, entry] of input.entries()) {
    if (!entry || typeof entry !== 'object') return { error: `Rule ${index + 1}: invalid rule` };

    const rule = normalizePolicyRule(entry as InterconnectPolicyRuleInput, context);

    if (isValidationError(rule)) return { error: `Rule ${index + 1}: ${rule.error}` };

    rules.push(rule.value);
  }

  return { value: rules };
}
