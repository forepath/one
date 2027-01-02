import {
  isValidationError,
  parseCidr,
  parseIpAddress,
  validateInterfaceName,
  type ValidationResult,
} from '@decabill/network-manager-api';

import type { NetworkAddressSpec, NetworkMasqueradeSpec, NetworkRouteSpec } from '../types/network-entries.types';

export function normalizeRoute(input: {
  destination?: unknown;
  gateway?: unknown;
  interface?: unknown;
  metric?: unknown;
}): ValidationResult<NetworkRouteSpec> {
  const destination = parseCidr(input.destination);

  if (isValidationError(destination)) return destination;

  if (destination.value.prefixLength === 0) {
    return { error: 'The default route cannot be changed' };
  }

  let gateway: string | null = null;

  if (typeof input.gateway === 'string' && input.gateway.trim()) {
    const parsed = parseIpAddress(input.gateway);

    if (isValidationError(parsed)) return parsed;

    if (parsed.value.family !== destination.value.family) {
      return { error: 'Gateway and destination must be of the same family' };
    }

    gateway = parsed.value.address;
  }

  let iface: string | null = null;

  if (typeof input.interface === 'string' && input.interface.trim()) {
    const parsed = validateInterfaceName(input.interface);

    if (isValidationError(parsed)) return parsed;

    iface = parsed.value;
  }

  if (!gateway && !iface) {
    return { error: 'A route needs a gateway or an interface' };
  }

  let metric: number | null = null;

  if (input.metric !== undefined && input.metric !== null && input.metric !== '') {
    const value = typeof input.metric === 'string' ? Number(input.metric) : input.metric;

    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4_294_967_295) {
      return { error: 'Invalid metric' };
    }

    metric = value;
  }

  return {
    value: { destination: destination.value.cidr, gateway, interface: iface, metric, family: destination.value.family },
  };
}

export function normalizeAddress(input: {
  interface?: unknown;
  address?: unknown;
}): ValidationResult<NetworkAddressSpec> {
  const iface = validateInterfaceName(input.interface);

  if (isValidationError(iface)) return iface;

  if (iface.value === 'lo') {
    return { error: 'Addresses on the loopback interface cannot be managed' };
  }

  const address = parseCidr(input.address, { allowHostBits: true });

  if (isValidationError(address)) return address;

  if (address.value.address === '0.0.0.0' || address.value.address === '::') {
    return { error: 'Invalid IP address' };
  }

  return { value: { interface: iface.value, address: address.value.cidr, family: address.value.family } };
}

export function normalizeMasquerade(input: {
  interface?: unknown;
  source?: unknown;
}): ValidationResult<NetworkMasqueradeSpec> {
  const iface = validateInterfaceName(input.interface);

  if (isValidationError(iface)) return iface;

  const source = parseCidr(input.source);

  if (isValidationError(source)) return source;

  return { value: { interface: iface.value, source: source.value.cidr, family: source.value.family } };
}

const OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

export function validateOwnerModule(raw: unknown): ValidationResult<string> {
  return typeof raw === 'string' && OWNER_MODULE_PATTERN.test(raw) ? { value: raw } : { error: 'Invalid owner module' };
}

export function validateOwnerRef(raw: unknown): ValidationResult<string> {
  return typeof raw === 'string' && OWNER_REF_PATTERN.test(raw) ? { value: raw } : { error: 'Invalid owner reference' };
}

/** Normalized spec of an owned entry (same validation as the customer endpoints). */
export function normalizeOwnedEntry(
  kind: unknown,
  spec: Record<string, unknown> | null | undefined,
): ValidationResult<Record<string, unknown>> {
  const input = spec ?? {};

  switch (kind) {
    case 'address': {
      const result = normalizeAddress(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'route': {
      const result = normalizeRoute(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'masquerade': {
      const result = normalizeMasquerade(input);

      return isValidationError(result) ? result : { value: { ...result.value } };
    }

    case 'forwarding':
      return input['family'] === 'ipv4' || input['family'] === 'ipv6'
        ? { value: { family: input['family'] } }
        : { error: 'family must be ipv4 or ipv6' };
    default:
      return { error: 'Invalid entry kind' };
  }
}
