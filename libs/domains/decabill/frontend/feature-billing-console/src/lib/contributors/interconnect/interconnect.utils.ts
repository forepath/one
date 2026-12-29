import {
  INTERCONNECT_MAX_COMMENT_LENGTH,
  INTERCONNECT_PEERING_MIN_PREFIX_V4,
  INTERCONNECT_PEERING_MIN_PREFIX_V6,
  INTERCONNECT_PEERING_PRIVATE_RANGES,
} from './interconnect.constants';
import type {
  InterconnectEndpointCandidate,
  InterconnectLink,
  InterconnectMember,
  InterconnectNetworkDetail,
  InterconnectPolicy,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
  InterconnectPolicyRuleInput,
  InterconnectSubnet,
} from './interconnect.types';

/** Byte counter in binary units (`1.5 MiB`). */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '-';

  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }

  return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
}

/** An IPv4 / IPv6 network in CIDR notation (shape check; the backend validates exactly). */
export function looksLikeCidr(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();
  const match = /^([0-9a-fA-F:.]+)\/(\d{1,3})$/.exec(text);

  if (!match) return false;

  const prefix = Number(match[2]);

  if (match[1].includes(':')) return prefix <= 128 && /^[0-9a-fA-F:]+$/.test(match[1]);

  const octets = match[1].split('.');

  return (
    prefix <= 32 && octets.length === 4 && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  );
}

function ipv4ToNumber(address: string): number | null {
  const octets = address.split('.');

  if (octets.length !== 4 || !octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)) return null;

  return octets.reduce((acc, octet) => acc * 256 + Number(octet), 0);
}

/** First 16 bits of an IPv6 address (`::` at the start: 0). */
function ipv6FirstHextet(address: string): number | null {
  if (address.startsWith('::')) return 0;

  const first = address.split(':')[0];

  return /^[0-9a-fA-F]{1,4}$/.test(first) ? Number.parseInt(first, 16) : null;
}

/**
 * Peering prefix check (mirrors the backend): a CIDR inside private address space (10.0.0.0/8, 172.16.0.0/12,
 * 192.168.0.0/16, 100.64.0.0/10, fc00::/7) of at least /8 (IPv4) or /32 (IPv6).
 */
export function isPrivatePeeringPrefix(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();

  if (!looksLikeCidr(text)) return false;

  const [address, lengthText] = text.split('/');
  const length = Number(lengthText);

  if (address.includes(':')) {
    const first = ipv6FirstHextet(address);

    return length >= INTERCONNECT_PEERING_MIN_PREFIX_V6 && first !== null && (first & 0xfe00) === 0xfc00;
  }

  const number = ipv4ToNumber(address);

  if (number === null || length < INTERCONNECT_PEERING_MIN_PREFIX_V4) return false;

  return INTERCONNECT_PEERING_PRIVATE_RANGES.filter((range) => !range.includes(':')).some((range) => {
    const [base, bitsText] = range.split('/');
    const bits = Number(bitsText);
    const size = 2 ** (32 - bits);

    return length >= bits && Math.floor(number / size) === Math.floor((ipv4ToNumber(base) as number) / size);
  });
}

/** An IPv4 / IPv6 address (shape check). */
export function looksLikeAddress(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();

  if (text.includes(':')) return /^[0-9a-fA-F:]{2,39}$/.test(text);

  const octets = text.split('.');

  return octets.length === 4 && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255);
}

/** A port (`443`) or a range (`8000-8100`), empty for every port. */
export function looksLikePortRange(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();

  if (!text) return true;

  const parts = text.split('-');

  if (parts.length > 2 || !parts.every((part) => /^\d{1,5}$/.test(part))) return false;

  const from = Number(parts[0]);
  const to = parts.length === 2 ? Number(parts[1]) : from;

  return from >= 1 && to <= 65535 && from <= to;
}

/** Prefixes typed as a list (comma, space or new line separated), trimmed and without duplicates. */
export function parsePrefixes(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

export function memberNames(members: readonly InterconnectMember[]): Map<string, string> {
  return new Map(members.map((member) => [member.id, member.name]));
}

/**
 * "A and B" of a link, with the member names of the network (unknown ends show their id prefix, the hidden end of a
 * peering link "Other network").
 */
export function linkEnds(link: InterconnectLink, names: ReadonlyMap<string, string>): { a: string; b: string } {
  const end = (id: string | null) =>
    id === null ? $localize`:@@featureInterconnect-colRemoteNetwork:Other network` : (names.get(id) ?? id.slice(0, 8));

  return { a: end(link.memberAId), b: end(link.memberBId) };
}

/** Row of the links table: the link with the names of both ends. */
export interface InterconnectLinkRow extends InterconnectLink {
  endA: string;
  endB: string;
}

export function buildLinkRows(
  links: readonly InterconnectLink[],
  members: readonly InterconnectMember[],
): InterconnectLinkRow[] {
  const names = memberNames(members);

  return links.map((link) => {
    const ends = linkEnds(link, names);

    return { ...link, endA: ends.a, endB: ends.b };
  });
}

/** A link end the viewer can pin an underlay endpoint for: a server of this network (not an external device). */
export function linkEndPinnable(
  link: Pick<InterconnectLink, 'memberAId' | 'memberBId'>,
  members: readonly InterconnectMember[],
  end: 'a' | 'b',
): boolean {
  const memberId = end === 'a' ? link.memberAId : link.memberBId;

  return !!memberId && members.some((member) => member.id === memberId && member.kind === 'server');
}

/** The link has a pinned underlay endpoint on at least one end. */
export function linkHasEndpointPin(link: Pick<InterconnectLink, 'endpointPinA' | 'endpointPinB'>): boolean {
  return !!link.endpointPinA || !!link.endpointPinB;
}

/**
 * Label of an endpoint candidate: `10.0.0.2 (enp7s0, private 10.0.0.0/16)` or `188.245.50.150 (public)`, with the
 * localized words for private / public.
 */
export function endpointCandidateLabel(
  candidate: InterconnectEndpointCandidate,
  words: { private: string; public: string },
): string {
  if (candidate.kind === 'public') return `${candidate.address} (${words.public})`;

  const network = [words.private, candidate.cidr].filter(Boolean).join(' ');

  return `${candidate.address} (${[candidate.interface, network].filter(Boolean).join(', ')})`;
}

/** Row of the subnets table: the subnet with the name of the announcing member. */
export interface InterconnectSubnetRow extends InterconnectSubnet {
  memberName: string;
}

export function buildSubnetRows(
  subnets: readonly InterconnectSubnet[],
  members: readonly InterconnectMember[],
): InterconnectSubnetRow[] {
  const names = memberNames(members);

  return subnets.map((subnet) => ({ ...subnet, memberName: names.get(subnet.memberId) ?? '-' }));
}

/** Members that may announce subnets behind them: gateways and external devices (e.g. an office router). */
export function subnetMembers(members: readonly InterconnectMember[]): InterconnectMember[] {
  return [...gatewayMembers(members), ...members.filter((member) => member.kind === 'external')];
}

/** Server members that carry peerings and BGP neighbors (gateways). */
export function gatewayMembers(members: readonly InterconnectMember[]): InterconnectMember[] {
  return members.filter((member) => member.kind === 'server' && member.role === 'gateway');
}

/** External devices connect to hubs and gateways only: at least one server with such a role is needed. */
export function hasTransitMember(members: readonly InterconnectMember[]): boolean {
  return members.some((member) => member.kind === 'server' && (member.role === 'hub' || member.role === 'gateway'));
}

/** Links of a network that are up / all links. */
export function linksUpCount(detail: Pick<InterconnectNetworkDetail, 'links'>): { up: number; total: number } {
  return { up: detail.links.filter((link) => link.status === 'up').length, total: detail.links.length };
}

// ---- policy editor ----

/** Editable policy row (strings for the form controls). */
export interface InterconnectPolicyRow {
  action: 'allow' | 'deny';
  protocol: InterconnectPolicyProtocol;
  port: string;
  sourceKind: InterconnectPolicyEndpointKind;
  sourceRef: string;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string;
  comment: string;
}

export function newPolicyRow(): InterconnectPolicyRow {
  return {
    action: 'allow',
    protocol: 'any',
    port: '',
    sourceKind: 'any',
    sourceRef: '',
    destinationKind: 'any',
    destinationRef: '',
    comment: '',
  };
}

export function toPolicyRows(policy: InterconnectPolicy | null): InterconnectPolicyRow[] {
  return (policy?.rules ?? []).map((rule) => ({
    action: rule.action,
    protocol: rule.protocol,
    port: rule.port ?? '',
    sourceKind: rule.sourceKind,
    sourceRef: rule.sourceRef ?? '',
    destinationKind: rule.destinationKind,
    destinationRef: rule.destinationRef ?? '',
    comment: rule.comment ?? '',
  }));
}

function portAllowed(protocol: InterconnectPolicyProtocol): boolean {
  return protocol === 'tcp' || protocol === 'udp';
}

function endpointValid(
  kind: InterconnectPolicyEndpointKind,
  ref: string,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): boolean {
  switch (kind) {
    case 'any':
      return true;
    case 'member':
      return context.memberIds.has(ref);
    case 'subnet':
      return context.subnetIds.has(ref);
    case 'cidr':
      return looksLikeCidr(ref);
  }
}

export function policyRowValid(
  row: InterconnectPolicyRow,
  context: { memberIds: ReadonlySet<string>; subnetIds: ReadonlySet<string> },
): boolean {
  return (
    looksLikePortRange(row.port) &&
    (portAllowed(row.protocol) || !row.port.trim()) &&
    endpointValid(row.sourceKind, row.sourceRef.trim(), context) &&
    endpointValid(row.destinationKind, row.destinationRef.trim(), context) &&
    row.comment.length <= INTERCONNECT_MAX_COMMENT_LENGTH
  );
}

/** Request rules of the editor rows (refs only where the kind needs one, ports only for TCP / UDP). */
export function toPolicyInput(rows: readonly InterconnectPolicyRow[]): InterconnectPolicyRuleInput[] {
  return rows.map((row) => ({
    action: row.action,
    protocol: row.protocol,
    ...(portAllowed(row.protocol) && row.port.trim() ? { port: row.port.trim() } : {}),
    sourceKind: row.sourceKind,
    ...(row.sourceKind !== 'any' ? { sourceRef: row.sourceRef.trim() } : {}),
    destinationKind: row.destinationKind,
    ...(row.destinationKind !== 'any' ? { destinationRef: row.destinationRef.trim() } : {}),
    ...(row.comment.trim() ? { comment: row.comment.trim() } : {}),
  }));
}

/** Readable side of a policy rule (member name, subnet CIDR, CIDR or "Any"). */
export function policyEndpointLabel(
  kind: InterconnectPolicyEndpointKind,
  ref: string | null,
  members: readonly InterconnectMember[],
  subnets: readonly InterconnectSubnet[],
  anyLabel: string,
): string {
  switch (kind) {
    case 'any':
      return anyLabel;
    case 'member':
      return members.find((member) => member.id === ref)?.name ?? ref ?? '-';
    case 'subnet':
      return subnets.find((subnet) => subnet.id === ref)?.cidr ?? ref ?? '-';
    case 'cidr':
      return ref ?? '-';
  }
}
