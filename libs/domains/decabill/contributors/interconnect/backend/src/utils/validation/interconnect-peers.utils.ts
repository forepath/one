import { isIP } from 'node:net';

import {
  isValidationError,
  type NetworkFamily,
  parseIpAddress,
  type ValidationResult,
} from '@decabill/network-manager-api';

import { INTERCONNECT_INTERFACE_NAME_PATTERN } from '../../constants/host/interconnect-host.constants';
import {
  MAX_INTERCONNECT_BGP_PASSWORD_LENGTH,
  MAX_INTERCONNECT_ENDPOINT_HOST_LENGTH,
} from '../../constants/interconnect-limits.constants';
import { INTERCONNECT_UNENCRYPTED_TRANSPORTS } from '../../constants/interconnect-model.constants';
import { UUID_PATTERN } from '../../constants/interconnect-peers.constants';
import type { InterconnectTransport } from '../../types/interconnect-model.types';

import { addressToBigInt, reservedRangeOf } from './interconnect-cidr.utils';

/** WireGuard key (public key or PSK): base64 of exactly 32 bytes (44 characters, one `=`), never all zero. */
export function validateWireguardKey(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') return { error: 'Key must be a string' };

  const value = raw.trim();

  if (!/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(value)) return { error: 'Invalid WireGuard key' };

  const bytes = Buffer.from(value, 'base64');

  if (bytes.length !== 32 || bytes.every((byte) => byte === 0)) return { error: 'Invalid WireGuard key' };

  return { value };
}

export function isUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_PATTERN.test(raw);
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
