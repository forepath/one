import { createHash, randomBytes } from 'node:crypto';

import {
  INTERCONNECT_INTERFACE_NAME_PATTERN,
  INTERCONNECT_INTERFACE_PREFIX,
} from '../constants/host/interconnect-host.constants';
import {
  INTERCONNECT_GRE_KEY_MAX,
  INTERCONNECT_GRE_KEY_MIN,
  INTERCONNECT_VNI_MAX,
  INTERCONNECT_VNI_MIN,
} from '../constants/interconnect-ranges.constants';
import type { CidrRange } from '../types/interconnect-validation.types';

import { addressToBigInt, bigIntToAddress, cidrRange } from './validation/interconnect-cidr.utils';

/**
 * Pure allocation of everything Interconnect numbers: network ranges from the overlay pool, member addresses, per-host
 * UDP ports, `dic-*` interface names, VXLAN VNIs, GRE keys, ASNs and the IPv6 ULA prefixes. Every allocator takes the
 * values in use and returns the first free value (deterministic) or null when exhausted.
 */

/**
 * First `/prefixLength` network of the pool that overlaps none of `used` (networks of the tenant, host ranges to
 * avoid). Skips whole used ranges at once, so large pools stay cheap.
 */
export function allocateNetworkCidr(pool: string, prefixLength: number, used: readonly string[]): string | null {
  const poolRange = cidrRange(pool);

  if (!poolRange || prefixLength < poolRange.prefixLength) return null;

  const bits = poolRange.family === 'ipv4' ? 32 : 128;

  if (prefixLength > bits) return null;

  const size = BigInt(1) << BigInt(bits - prefixLength);
  const usedRanges = used
    .map((cidr) => cidrRange(cidr))
    .filter((range): range is CidrRange => !!range && range.family === poolRange.family)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  let candidate = poolRange.start;

  while (candidate + size - BigInt(1) <= poolRange.end) {
    const end = candidate + size - BigInt(1);
    const blocker = usedRanges.find((range) => range.start <= end && candidate <= range.end);

    if (!blocker) {
      return `${bigIntToAddress(candidate, poolRange.family)}/${prefixLength}`;
    }

    // Next aligned candidate after the blocking range.
    const next = blocker.end + BigInt(1);

    candidate = ((next + size - BigInt(1)) / size) * size;
  }

  return null;
}

/**
 * First free host address of an IPv4 network (from `.1`; network and broadcast address are never used) or of an IPv6
 * network (from `::1`).
 */
export function allocateMemberAddress(networkCidr: string, used: readonly string[]): string | null {
  const range = cidrRange(networkCidr);

  if (!range) return null;

  const taken = new Set(
    used.map((address) => addressToBigInt(address.split('/')[0])?.value).filter((v): v is bigint => v !== undefined),
  );
  const last = range.family === 'ipv4' ? range.end - BigInt(1) : range.end;
  // Bounded: a /16 has 65534 hosts; larger IPv6 ranges stop long before exhausting.
  const limit = range.start + BigInt(1) + BigInt(1_000_000);

  for (let candidate = range.start + BigInt(1); candidate <= last && candidate < limit; candidate++) {
    if (!taken.has(candidate)) return bigIntToAddress(candidate, range.family);
  }

  return null;
}

/** Offset of an address inside its network (`10.200.0.7` in `10.200.0.0/24` → 7). */
export function hostOffset(networkCidr: string, address: string): bigint | null {
  const range = cidrRange(networkCidr);
  const value = addressToBigInt(address);

  if (!range || !value || value.family !== range.family) return null;

  if (value.value < range.start || value.value > range.end) return null;

  return value.value - range.start;
}

/** IPv6 overlay address mirroring the IPv4 host offset (`10.200.0.7` → `fdxx:…:n::7`). */
export function deriveMemberIpv6Address(ipv6Cidr: string, ipv4Cidr: string, ipv4Address: string): string | null {
  const range = cidrRange(ipv6Cidr);
  const offset = hostOffset(ipv4Cidr, ipv4Address);

  if (!range || range.family !== 'ipv6' || offset === null) return null;

  const value = range.start + offset;

  return value <= range.end ? bigIntToAddress(value, 'ipv6') : null;
}

/** First port of the range not used on the host (links of all networks of the host, plus `reserved`). */
export function allocatePort(
  range: { start: number; end: number },
  usedOnHost: Iterable<number | null | undefined>,
  reserved: readonly number[] = [],
): number | null {
  const taken = new Set<number>([...reserved]);

  for (const port of usedOnHost) {
    if (typeof port === 'number') taken.add(port);
  }

  for (let port = range.start; port <= range.end; port++) {
    if (!taken.has(port)) return port;
  }

  return null;
}

/**
 * `dic-<8 hex>` interface name of a link, the same on both ends: taken from the link id (four 8-hex windows), then
 * from a hash of the id with a counter, avoiding names in use on either host.
 */
export function allocateInterfaceName(linkId: string, used: ReadonlySet<string>): string | null {
  const hex = linkId.toLowerCase().replace(/[^0-9a-f]/g, '');
  const candidates: string[] = [];

  for (let offset = 0; offset + 8 <= hex.length && candidates.length < 4; offset += 8) {
    candidates.push(hex.slice(offset, offset + 8));
  }

  for (let counter = 0; counter < 64; counter++) {
    candidates.push(createHash('sha256').update(`${linkId}:${counter}`).digest('hex').slice(0, 8));
  }

  for (const candidate of candidates) {
    const name = `${INTERCONNECT_INTERFACE_PREFIX}${candidate}`;

    if (INTERCONNECT_INTERFACE_NAME_PATTERN.test(name) && !used.has(name)) return name;
  }

  return null;
}

function seededProbe(
  seed: string,
  min: number,
  max: number,
  used: ReadonlySet<number>,
  attempts = 4096,
): number | null {
  const span = max - min + 1;
  const start = Number.parseInt(createHash('sha256').update(seed).digest('hex').slice(0, 12), 16) % span;

  for (let step = 0; step < Math.min(span, attempts); step++) {
    const value = min + ((start + step) % span);

    if (!used.has(value)) return value;
  }

  return null;
}

/** VXLAN network identifier of a link (stable per link id, unique among the VNIs of both hosts). */
export function allocateVni(linkId: string, used: ReadonlySet<number>): number | null {
  return seededProbe(`vni:${linkId}`, INTERCONNECT_VNI_MIN, INTERCONNECT_VNI_MAX, used);
}

/** GRE key of a link (stable per link id, unique among the keys of both hosts). */
export function allocateGreKey(linkId: string, used: ReadonlySet<number>): number | null {
  return seededProbe(`gre:${linkId}`, INTERCONNECT_GRE_KEY_MIN, INTERCONNECT_GRE_KEY_MAX, used);
}

/** First free ASN of the range. */
export function allocateAsn(range: { start: number; end: number }, used: Iterable<number>): number | null {
  const taken = new Set(used);

  for (let asn = range.start; asn <= range.end && asn - range.start < 1_000_000; asn++) {
    if (!taken.has(asn)) return asn;
  }

  return null;
}

/** Random RFC 4193 unique local /48 (`fdxx:xxxx:xxxx::/48`, 40-bit global id). */
export function generateUlaPrefix(random: (size: number) => Buffer = randomBytes): string {
  const bytes = random(5);
  const value =
    (BigInt(0xfd) << BigInt(120)) | (BigInt(`0x${Buffer.from(bytes.subarray(0, 5)).toString('hex')}`) << BigInt(80));

  return `${bigIntToAddress(value, 'ipv6')}/48`;
}

/** First free /64 of the ULA /48 (subnet id 1 upwards; 0 stays unused). */
export function allocateUlaNetwork(ula48: string, used: readonly (string | null)[]): string | null {
  const range = cidrRange(ula48);

  if (!range || range.family !== 'ipv6' || range.prefixLength !== 48) return null;

  const taken = new Set(
    used
      .map((cidr) => (cidr ? cidrRange(cidr) : null))
      .filter((entry): entry is CidrRange => !!entry && entry.family === 'ipv6')
      .filter((entry) => entry.start >= range.start && entry.start <= range.end)
      .map((entry) => (entry.start >> BigInt(64)) & BigInt(0xffff)),
  );

  for (let subnet = BigInt(1); subnet <= BigInt(0xffff); subnet++) {
    if (!taken.has(subnet)) {
      return `${bigIntToAddress(range.start | (subnet << BigInt(64)), 'ipv6')}/64`;
    }
  }

  return null;
}
