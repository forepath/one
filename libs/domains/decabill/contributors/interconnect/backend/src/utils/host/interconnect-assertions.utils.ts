import { isValidationError, parseCidr } from '@decabill/network-manager-api';

import { INTERCONNECT_INTERFACE_NAME_PATTERN } from '../../constants/host/interconnect-host.constants';
import { validateEndpointHost } from '../validation/interconnect-peers.utils';

export function assertInterfaceName(name: string): void {
  if (!INTERCONNECT_INTERFACE_NAME_PATTERN.test(name)) throw new Error(`Invalid interface name ${name}`);
}

export function assertInteger(value: number | null, min: number, max: number, label: string): number {
  if (value === null || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${label}`);
  }

  return value;
}

export function assertAddress(value: string | null, label: string): string {
  const parsed = value ? parseCidr(value) : null;

  if (
    !parsed ||
    isValidationError(parsed) ||
    parsed.value.prefixLength !== (parsed.value.family === 'ipv4' ? 32 : 128)
  ) {
    throw new Error(`Invalid ${label}`);
  }

  return parsed.value.address;
}

export function assertCidr(value: string, label: string, allowHostBits = false): string {
  const parsed = parseCidr(value, { allowHostBits });

  if (isValidationError(parsed)) throw new Error(`Invalid ${label}`);

  return parsed.value.cidr;
}

/** `addr:port`, `[v6]:port` or `host.name:port` (external members with a fixed endpoint). */
export function assertEndpoint(value: string | null): string {
  if (value === null) return '-';

  const match = /^(?:\[([0-9a-f:.]+)\]|([^:[\]]+)):(\d{1,5})$/i.exec(value);

  if (!match) throw new Error('Invalid endpoint');

  const host = match[1] ?? match[2];
  const port = assertInteger(Number.parseInt(match[3], 10), 1, 65535, 'endpoint port');
  const parsed = validateEndpointHost(host);

  if (isValidationError(parsed) || !parsed.value) throw new Error('Invalid endpoint');

  return parsed.value.includes(':') ? `[${parsed.value}]:${port}` : `${parsed.value}:${port}`;
}
