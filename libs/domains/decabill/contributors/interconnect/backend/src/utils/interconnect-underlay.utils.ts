import type {
  UnderlayChoice,
  UnderlayEndpointCandidate,
  UnderlayEndpointInfo,
  UnderlayEndpointPins,
  UnderlayPrivateNetwork,
} from '../types/interconnect-topology.types';

import { cidrContains, cidrRange } from './validation/interconnect-cidr.utils';

/**
 * Underlay addresses of a server end (public IPv4, public IPv6, then the addresses of its detected private networks,
 * IPv4 first). External members have none (their endpoint is their own).
 */
export function underlayEndpointCandidates(info: UnderlayEndpointInfo): UnderlayEndpointCandidate[] {
  if (info.kind !== 'server') return [];

  const result: UnderlayEndpointCandidate[] = [];
  const seen = new Set<string>();
  const add = (candidate: UnderlayEndpointCandidate): void => {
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
export function activePin(
  info: UnderlayEndpointInfo,
  pin: string | null | undefined,
): { candidate: UnderlayEndpointCandidate | null; stale: boolean } {
  if (!pin || info.kind !== 'server') return { candidate: null, stale: false };

  const candidate = underlayEndpointCandidates(info).find((entry) => entry.address === pin) ?? null;

  return { candidate, stale: !candidate };
}

/** The other end's address for a pinned end: same private network (private pin), else its public address. */
export function counterpart(
  pinned: UnderlayEndpointCandidate,
  other: UnderlayEndpointInfo,
): UnderlayEndpointCandidate | null {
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
export function pinnedUnderlay(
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

export function familyOf(address: string): 'ipv4' | 'ipv6' | null {
  return cidrRange(address)?.family ?? null;
}

export function minMtu(...values: (number | null | undefined)[]): number | null {
  const known = values.filter((value): value is number => typeof value === 'number' && value > 0);

  return known.length > 0 ? Math.min(...known) : null;
}

/** Private network shared by both hosts (same network, both addresses inside it), IPv4 first. */
export function sharedPrivateNetwork(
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

export function automaticUnderlay(
  a: UnderlayEndpointInfo,
  b: UnderlayEndpointInfo,
  preferPrivate: boolean,
): UnderlayChoice | null {
  if (a.kind === 'external' && b.kind === 'external') return null;

  if (a.kind === 'server' && b.kind === 'server' && preferPrivate) {
    const confirmed = (networks: readonly UnderlayPrivateNetwork[] | undefined): UnderlayPrivateNetwork[] =>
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
