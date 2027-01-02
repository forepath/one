import {
  INTERCONNECT_PEERING_MIN_PREFIX_V4,
  INTERCONNECT_PEERING_MIN_PREFIX_V6,
  INTERCONNECT_PEERING_PRIVATE_RANGES,
} from '../constants/interconnect-limits.constants';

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

export function ipv4ToNumber(address: string): number | null {
  const octets = address.split('.');

  if (octets.length !== 4 || !octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)) return null;

  return octets.reduce((acc, octet) => acc * 256 + Number(octet), 0);
}

/** First 16 bits of an IPv6 address (`::` at the start: 0). */
export function ipv6FirstHextet(address: string): number | null {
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
