import { isIP } from 'node:net';

import { ipv6ToBytes, isValidationError, type NetworkFamily, parseCidr } from '@decabill/network-manager-api';

import { INTERCONNECT_RESERVED_RANGES } from '../../constants/interconnect-address-ranges.constants';
import { FAMILY_BITS } from '../../constants/interconnect-cidr.constants';
import type { CidrRange } from '../../types/interconnect-validation.types';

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

/** Label of the reserved range the network overlaps (or null). */
export function reservedRangeOf(cidr: string): string | null {
  const match = INTERCONNECT_RESERVED_RANGES.find((range) => cidrsOverlap(range.cidr, cidr));

  return match?.label ?? null;
}

/** First of `protectedPrefixes` the prefix overlaps (or null). */
export function overlappingPrefix(cidr: string, protectedPrefixes: readonly string[]): string | null {
  return protectedPrefixes.find((entry) => cidrsOverlap(entry, cidr)) ?? null;
}
