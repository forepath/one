import {
  isValidationError,
  type NetworkCidr,
  type NetworkFamily,
  parseCidr,
  type ValidationResult,
} from '@decabill/network-manager-api';

import {
  INTERCONNECT_PEERING_MIN_PREFIX_LENGTH,
  INTERCONNECT_PEERING_PRIVATE_RANGES,
} from '../../constants/interconnect-address-ranges.constants';
import { MAX_INTERCONNECT_PEERING_PREFIXES } from '../../constants/interconnect-limits.constants';
import type { OverlayConflict } from '../../types/interconnect-validation.types';

import { cidrContains, cidrRange, cidrsOverlap, reservedRangeOf } from './interconnect-cidr.utils';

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

/** Whether `cidr` lies completely inside {@link INTERCONNECT_PEERING_PRIVATE_RANGES}. */
export function isPrivatePeeringPrefix(cidr: string): boolean {
  return INTERCONNECT_PEERING_PRIVATE_RANGES.some((range) => cidrContains(range, cidr));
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
