import {
  INTERCONNECT_DEFAULT_MTU,
  INTERCONNECT_MIN_MTU,
  type InterconnectMemberKind,
  type InterconnectMemberRole,
  type InterconnectMemberStatus,
  type InterconnectTransport,
  type InterconnectUnderlay,
} from '../constants/interconnect.constants';

import { cidrContains, cidrRange, isUnencryptedTransport } from './interconnect-validation.utils';

/**
 * Pure topology of a network: which members get a link (full mesh, hub and spoke, external devices to hubs and
 * gateways), which underlay a link uses (private network when both ends share one) and the link MTU.
 */

export interface TopologyMember {
  id: string;
  kind: InterconnectMemberKind;
  role: InterconnectMemberRole;
  status?: InterconnectMemberStatus;
}

/** A link between two members; `memberAId` < `memberBId` (stable pair order). */
export interface DesiredLinkPair {
  memberAId: string;
  memberBId: string;
}

export function linkPairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function pair(a: string, b: string): DesiredLinkPair {
  return a < b ? { memberAId: a, memberBId: b } : { memberAId: b, memberBId: a };
}

/** Members that take part in the topology (leaving members are being removed). */
function participants(members: readonly TopologyMember[]): TopologyMember[] {
  return members.filter((member) => member.status !== 'leaving');
}

/**
 * Links a network should have:
 * - without hubs: full mesh of the servers (gateways included),
 * - with at least one hub: hubs and gateways mesh with each other, spokes (role `member`) link to every hub,
 * - external members link to every hub and gateway (none: no links, see {@link externalMembersWithoutTransit}).
 * Sorted by pair key (deterministic).
 */
export function computeDesiredLinks(members: readonly TopologyMember[]): DesiredLinkPair[] {
  const active = participants(members);
  const servers = active.filter((member) => member.kind === 'server');
  const externals = active.filter((member) => member.kind === 'external');
  const hubs = servers.filter((member) => member.role === 'hub');
  const transit = servers.filter((member) => member.role === 'hub' || member.role === 'gateway');
  const pairs = new Map<string, DesiredLinkPair>();
  const add = (a: string, b: string) => {
    if (a !== b) pairs.set(linkPairKey(a, b), pair(a, b));
  };

  if (hubs.length === 0) {
    for (let i = 0; i < servers.length; i++) {
      for (let j = i + 1; j < servers.length; j++) add(servers[i].id, servers[j].id);
    }
  } else {
    for (let i = 0; i < transit.length; i++) {
      for (let j = i + 1; j < transit.length; j++) add(transit[i].id, transit[j].id);
    }

    for (const spoke of servers.filter((member) => member.role === 'member')) {
      for (const hub of hubs) add(spoke.id, hub.id);
    }
  }

  for (const external of externals) {
    for (const server of transit) add(external.id, server.id);
  }

  return [...pairs.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, value]) => value);
}

/** External members need at least one hub or gateway server to connect to. */
export function externalMembersWithoutTransit(members: readonly TopologyMember[]): boolean {
  const active = participants(members);

  return (
    active.some((member) => member.kind === 'external') &&
    !active.some((member) => member.kind === 'server' && (member.role === 'hub' || member.role === 'gateway'))
  );
}

/** Links of `desired` that do not exist yet and existing links that are no longer wanted. */
export function diffLinks<T extends DesiredLinkPair>(
  existing: readonly T[],
  desired: readonly DesiredLinkPair[],
): { create: DesiredLinkPair[]; remove: T[]; keep: T[] } {
  const wanted = new Set(desired.map((link) => linkPairKey(link.memberAId, link.memberBId)));
  const present = new Set(existing.map((link) => linkPairKey(link.memberAId, link.memberBId)));

  return {
    create: desired.filter((link) => !present.has(linkPairKey(link.memberAId, link.memberBId))),
    remove: existing.filter((link) => !wanted.has(linkPairKey(link.memberAId, link.memberBId))),
    keep: existing.filter((link) => wanted.has(linkPairKey(link.memberAId, link.memberBId))),
  };
}

// ---- underlay ----

/** Private network of a host (Network Manager detection: provider private IP / RFC1918 / ULA on other interfaces). */
export interface UnderlayPrivateNetwork {
  /**
   * The provider confirms this private network (its private IP of the server). Only confirmed networks are chosen
   * automatically: a shared subnet alone does not prove the servers can reach each other (e.g. local VLANs, dummies).
   * Unconfirmed networks stay available for a manual endpoint pin.
   */
  providerMatch?: boolean;
  /** Address of the host in the network. */
  address: string;
  /** The network (e.g. a provider private network `10.0.0.0/16`). */
  cidr: string;
  interface: string;
  mtu?: number | null;
}

export interface UnderlayEndpointInfo {
  kind: InterconnectMemberKind;
  publicIpv4?: string | null;
  publicIpv6?: string | null;
  /** MTU of the public interface (null: 1500 assumed). */
  publicMtu?: number | null;
  privateNetworks?: readonly UnderlayPrivateNetwork[];
  /** External members: fixed endpoint (host name or address) or null (roaming, connects to the servers). */
  endpointHost?: string | null;
}

export interface UnderlayChoice {
  underlay: InterconnectUnderlay;
  family: 'ipv4' | 'ipv6';
  endpointA: string | null;
  endpointB: string | null;
  /** Interfaces carrying the link on each server end (private underlay). */
  interfaceA: string | null;
  interfaceB: string | null;
  /** Smallest MTU of the underlay interfaces (null: unknown). */
  underlayMtu: number | null;
  /** Pinned ends whose address is no longer detected on the server (ignored, chosen automatically). */
  stalePins?: ('a' | 'b')[];
}

/** Underlay addresses the customer pinned per link end (null / undefined: automatic). */
export interface UnderlayEndpointPins {
  a?: string | null;
  b?: string | null;
}

/** An underlay address a server end can use (public address or address in a detected private network). */
export interface UnderlayEndpointCandidate {
  address: string;
  family: 'ipv4' | 'ipv6';
  kind: 'public' | 'private';
  interface: string | null;
  cidr: string | null;
  mtu?: number | null;
}

/**
 * Underlay addresses of a server end (public IPv4, public IPv6, then the addresses of its detected private networks,
 * IPv4 first). External members have none (their endpoint is their own).
 */
export function underlayEndpointCandidates(info: UnderlayEndpointInfo): UnderlayEndpointCandidate[] {
  if (info.kind !== 'server') return [];

  const result: UnderlayEndpointCandidate[] = [];
  const seen = new Set<string>();
  const add = (candidate: UnderlayEndpointCandidate) => {
    if (seen.has(candidate.address)) return;

    seen.add(candidate.address);
    result.push(candidate);
  };

  if (info.publicIpv4 && familyOf(info.publicIpv4) === 'ipv4') {
    add({ address: info.publicIpv4, family: 'ipv4', kind: 'public', interface: null, cidr: null, mtu: info.publicMtu });
  }

  if (info.publicIpv6 && familyOf(info.publicIpv6) === 'ipv6') {
    add({ address: info.publicIpv6, family: 'ipv6', kind: 'public', interface: null, cidr: null, mtu: info.publicMtu });
  }

  const privates = (info.privateNetworks ?? [])
    .map((network) => ({ network, range: cidrRange(network.cidr) }))
    .filter(({ network, range }) => !!range && cidrContains(network.cidr, network.address))
    .sort((left, right) => (left.range?.family === right.range?.family ? 0 : left.range?.family === 'ipv4' ? -1 : 1));

  for (const { network, range } of privates) {
    add({
      address: network.address,
      family: range?.family ?? 'ipv4',
      kind: 'private',
      interface: network.interface,
      cidr: range?.cidr ?? network.cidr,
      mtu: network.mtu,
    });
  }

  return result;
}

/** The pinned address is one of the server end's candidates (still detected). */
export function isPinActive(info: UnderlayEndpointInfo, pin: string | null | undefined): boolean {
  return !!pin && info.kind === 'server' && underlayEndpointCandidates(info).some((entry) => entry.address === pin);
}

/** A pin still detected on the end (candidate), or a stale pin (address gone: automatic again). */
function activePin(
  info: UnderlayEndpointInfo,
  pin: string | null | undefined,
): { candidate: UnderlayEndpointCandidate | null; stale: boolean } {
  if (!pin || info.kind !== 'server') return { candidate: null, stale: false };

  const candidate = underlayEndpointCandidates(info).find((entry) => entry.address === pin) ?? null;

  return { candidate, stale: !candidate };
}

/** The other end's address for a pinned end: same private network (private pin), else its public address. */
function counterpart(pinned: UnderlayEndpointCandidate, other: UnderlayEndpointInfo): UnderlayEndpointCandidate | null {
  const candidates = underlayEndpointCandidates(other).filter(
    (candidate) => candidate.family === pinned.family && candidate.address !== pinned.address,
  );

  if (pinned.kind === 'private') {
    return candidates.find((candidate) => candidate.kind === 'private' && candidate.cidr === pinned.cidr) ?? null;
  }

  return candidates.find((candidate) => candidate.kind === 'public') ?? null;
}

/**
 * Underlay with at least one pinned end: both pins (same family) are used as they are; a single pin picks the other
 * end's address in the same private network (private pin) or its public address of the same family. External ends keep
 * their own endpoint (family of a literal endpoint address must match). Null when the ends cannot reach each other.
 */
function pinnedUnderlay(
  a: UnderlayEndpointInfo,
  b: UnderlayEndpointInfo,
  pinA: UnderlayEndpointCandidate | null,
  pinB: UnderlayEndpointCandidate | null,
): UnderlayChoice | null {
  if (a.kind === 'external' && b.kind === 'external') return null;

  const pinned = (pinA ?? pinB) as UnderlayEndpointCandidate;
  const resolveEnd = (
    info: UnderlayEndpointInfo,
    pin: UnderlayEndpointCandidate | null,
  ): UnderlayEndpointCandidate | 'external' | null => {
    if (info.kind === 'external') {
      const endpointFamily = info.endpointHost ? familyOf(info.endpointHost) : null;

      return endpointFamily && endpointFamily !== pinned.family ? null : 'external';
    }

    return pin ?? counterpart(pinned, info);
  };
  const endA = resolveEnd(a, pinA);
  const endB = resolveEnd(b, pinB);

  if (!endA || !endB) return null;

  const serverEnds = [endA, endB].filter((end): end is UnderlayEndpointCandidate => end !== 'external');

  if (serverEnds.some((end) => end.family !== pinned.family)) return null;

  return {
    underlay: serverEnds.every((end) => end.kind === 'private') ? 'private' : 'public',
    family: pinned.family,
    endpointA: endA === 'external' ? (a.endpointHost ?? null) : endA.address,
    endpointB: endB === 'external' ? (b.endpointHost ?? null) : endB.address,
    interfaceA: endA === 'external' ? null : endA.interface,
    interfaceB: endB === 'external' ? null : endB.interface,
    underlayMtu: minMtu(...serverEnds.map((end) => end.mtu)),
  };
}

function familyOf(address: string): 'ipv4' | 'ipv6' | null {
  return cidrRange(address)?.family ?? null;
}

function minMtu(...values: (number | null | undefined)[]): number | null {
  const known = values.filter((value): value is number => typeof value === 'number' && value > 0);

  return known.length > 0 ? Math.min(...known) : null;
}

/** Private network shared by both hosts (same network, both addresses inside it), IPv4 first. */
function sharedPrivateNetwork(
  a: readonly UnderlayPrivateNetwork[],
  b: readonly UnderlayPrivateNetwork[],
): { a: UnderlayPrivateNetwork; b: UnderlayPrivateNetwork } | null {
  const matches: { a: UnderlayPrivateNetwork; b: UnderlayPrivateNetwork; family: 'ipv4' | 'ipv6' }[] = [];

  for (const left of a) {
    const leftRange = cidrRange(left.cidr);

    if (!leftRange || !cidrContains(left.cidr, left.address)) continue;

    for (const right of b) {
      const rightRange = cidrRange(right.cidr);

      if (!rightRange || rightRange.cidr !== leftRange.cidr || !cidrContains(right.cidr, right.address)) continue;

      if (left.address === right.address) continue;

      matches.push({ a: left, b: right, family: leftRange.family });
    }
  }

  return matches.find((match) => match.family === 'ipv4') ?? matches[0] ?? null;
}

/**
 * Underlay of a link: pinned ends (`pins`, see {@link pinnedUnderlay}) first; stale pins (address no longer detected)
 * fall back to the automatic choice and are reported in `stalePins`. Automatic: private addresses when both servers
 * have an address in the same private network (preferred),
 * else the public addresses (IPv4 when both have one, else IPv6). External members connect over the public underlay
 * to the server's address of the family of their endpoint (roaming devices: the server's IPv4 first). Null when the
 * ends share no family.
 */
export function chooseUnderlay(
  a: UnderlayEndpointInfo,
  b: UnderlayEndpointInfo,
  options: { preferPrivate?: boolean; pins?: UnderlayEndpointPins } = {},
): UnderlayChoice | null {
  const pinA = activePin(a, options.pins?.a);
  const pinB = activePin(b, options.pins?.b);
  const stalePins = [...(pinA.stale ? ['a' as const] : []), ...(pinB.stale ? ['b' as const] : [])];

  if (pinA.candidate || pinB.candidate) {
    const pinned = pinnedUnderlay(a, b, pinA.candidate, pinB.candidate);

    return pinned && stalePins.length > 0 ? { ...pinned, stalePins } : pinned;
  }

  const automatic = automaticUnderlay(a, b, options.preferPrivate ?? true);

  return automatic && stalePins.length > 0 ? { ...automatic, stalePins } : automatic;
}

function automaticUnderlay(
  a: UnderlayEndpointInfo,
  b: UnderlayEndpointInfo,
  preferPrivate: boolean,
): UnderlayChoice | null {
  if (a.kind === 'external' && b.kind === 'external') return null;

  if (a.kind === 'server' && b.kind === 'server' && preferPrivate) {
    const confirmed = (networks: readonly UnderlayPrivateNetwork[] | undefined) =>
      (networks ?? []).filter((network) => network.providerMatch === true);
    const shared = sharedPrivateNetwork(confirmed(a.privateNetworks), confirmed(b.privateNetworks));

    if (shared) {
      return {
        underlay: 'private',
        family: familyOf(shared.a.address) ?? 'ipv4',
        endpointA: shared.a.address,
        endpointB: shared.b.address,
        interfaceA: shared.a.interface,
        interfaceB: shared.b.interface,
        underlayMtu: minMtu(shared.a.mtu, shared.b.mtu),
      };
    }
  }

  if (a.kind === 'external' || b.kind === 'external') {
    const external = a.kind === 'external' ? a : b;
    const server = a.kind === 'external' ? b : a;
    const endpointFamily = external.endpointHost ? familyOf(external.endpointHost) : null;
    const family: 'ipv4' | 'ipv6' | null =
      endpointFamily ?? (server.publicIpv4 ? 'ipv4' : server.publicIpv6 ? 'ipv6' : null);
    const serverAddress = family === 'ipv4' ? server.publicIpv4 : family === 'ipv6' ? server.publicIpv6 : null;

    if (!family || !serverAddress) return null;

    const externalEndpoint = external.endpointHost ?? null;

    return {
      underlay: 'public',
      family,
      endpointA: a.kind === 'external' ? externalEndpoint : serverAddress,
      endpointB: b.kind === 'external' ? externalEndpoint : serverAddress,
      interfaceA: null,
      interfaceB: null,
      underlayMtu: minMtu(server.publicMtu),
    };
  }

  for (const family of ['ipv4', 'ipv6'] as const) {
    const left = family === 'ipv4' ? a.publicIpv4 : a.publicIpv6;
    const right = family === 'ipv4' ? b.publicIpv4 : b.publicIpv6;

    if (left && right) {
      return {
        underlay: 'public',
        family,
        endpointA: left,
        endpointB: right,
        interfaceA: null,
        interfaceB: null,
        underlayMtu: minMtu(a.publicMtu, b.publicMtu),
      };
    }
  }

  return null;
}

// ---- transport and MTU ----

/** Encapsulation overhead per transport and underlay family (bytes). */
export const INTERCONNECT_TRANSPORT_OVERHEAD: Readonly<Record<InterconnectTransport, { ipv4: number; ipv6: number }>> =
  {
    wireguard: { ipv4: 60, ipv6: 80 },
    gre: { ipv4: 24, ipv6: 48 },
    gretap: { ipv4: 38, ipv6: 62 },
    vxlan: { ipv4: 50, ipv6: 70 },
  };

/** External devices only speak WireGuard; servers use the network's (or the link's) transport. */
export function resolveLinkTransport(
  defaultTransport: InterconnectTransport,
  aKind: InterconnectMemberKind,
  bKind: InterconnectMemberKind,
  override?: InterconnectTransport | null,
): InterconnectTransport {
  if (aKind === 'external' || bKind === 'external') return 'wireguard';

  return override ?? defaultTransport;
}

/**
 * MTU of a link: the network's MTU or the transport default, lowered to fit the underlay (e.g. 1450 on provider
 * private networks), never below 1280.
 */
export function linkMtu(
  transport: InterconnectTransport,
  context: { networkMtu?: number | null; underlayMtu?: number | null; family?: 'ipv4' | 'ipv6' } = {},
): number {
  const base = context.networkMtu ?? INTERCONNECT_DEFAULT_MTU[transport];
  const overhead = INTERCONNECT_TRANSPORT_OVERHEAD[transport][context.family ?? 'ipv4'];
  const fitted = context.underlayMtu ? Math.min(base, context.underlayMtu - overhead) : base;

  return Math.max(INTERCONNECT_MIN_MTU, fitted);
}

/** Response flag of a link: traffic crosses the underlay unencrypted. */
export function linkIsUnencrypted(transport: InterconnectTransport): boolean {
  return isUnencryptedTransport(transport);
}

/** Pre-shared key generations of a link (both ends applied up to `pskAppliedA/B`). */
export interface LinkPskGenerations {
  pskEnabled: boolean;
  pskGeneration: number;
  pskAppliedA: number;
  pskAppliedB: number;
}

/** Next key generation, above everything either end applied (rotation: both ends get a new key). */
export function nextPskGeneration(link: Omit<LinkPskGenerations, 'pskEnabled'>): number {
  return Math.max(link.pskAppliedA, link.pskAppliedB, link.pskGeneration) + 1;
}

/**
 * Rebuilding a link rotates its pre-shared key (decision): a server-to-server link with a key gets a new generation.
 * Links to external devices keep theirs (the device holds the key from the browser; rotate it explicitly there).
 * Returns true when the generation changed.
 */
export function rotatePskOnRebuild(
  link: LinkPskGenerations,
  aKind: InterconnectMemberKind,
  bKind: InterconnectMemberKind,
): boolean {
  if (!link.pskEnabled || aKind === 'external' || bKind === 'external') return false;

  link.pskGeneration = nextPskGeneration(link);

  return true;
}
