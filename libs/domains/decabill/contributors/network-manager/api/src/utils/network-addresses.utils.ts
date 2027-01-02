import { isIP } from 'node:net';

import { BadRequestException } from '@nestjs/common';

import type { NetworkFamily } from '../types/network-firewall-rule.types';
import type { NetworkCidr, ValidationResult } from '../types/network-validation.types';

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

/** Literal IPv4 / IPv6 only (blocks hostnames and shell metacharacters of a poisoned snapshot). */
export function resolvePublicIp(item: { serverInfoSnapshot?: Record<string, unknown> | null }): string {
  const snapshot = item.serverInfoSnapshot;
  const ip = snapshot && typeof snapshot['publicIp'] === 'string' ? snapshot['publicIp'].trim() : '';

  if (!ip || isIP(ip) === 0) {
    throw new BadRequestException('Service public IP is not available');
  }

  return ip;
}
