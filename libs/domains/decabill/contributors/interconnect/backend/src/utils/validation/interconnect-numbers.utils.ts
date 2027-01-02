import { isIP } from 'node:net';

import type { ValidationResult } from '@decabill/network-manager-api';

import {
  INTERCONNECT_ASN_MAX,
  INTERCONNECT_ASN_MIN,
  INTERCONNECT_GRE_KEY_MAX,
  INTERCONNECT_GRE_KEY_MIN,
  INTERCONNECT_MAX_METRIC,
  INTERCONNECT_MAX_MTU,
  INTERCONNECT_MIN_MTU,
  INTERCONNECT_VNI_MAX,
  INTERCONNECT_VNI_MIN,
} from '../../constants/interconnect-ranges.constants';

import { bigIntToAddress } from './interconnect-cidr.utils';

/** Route metric of an announced subnet. */
export function validateMetric(raw: unknown, fallback: number): ValidationResult<number> {
  if (raw === undefined || raw === null || raw === '') return { value: fallback };

  const value = typeof raw === 'string' && /^\d{1,5}$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : raw;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > INTERCONNECT_MAX_METRIC) {
    return { error: `Metric must be between 0 and ${INTERCONNECT_MAX_METRIC}` };
  }

  return { value };
}

export function toInteger(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : null;

  if (typeof raw === 'string' && /^\d{1,16}$/.test(raw.trim())) return Number.parseInt(raw.trim(), 10);

  return null;
}

/** AS number inside the range (default: private 4-byte ASNs). */
export function validateAsn(
  raw: unknown,
  range: { min: number; max: number } = { min: INTERCONNECT_ASN_MIN, max: INTERCONNECT_ASN_MAX },
): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < range.min || value > range.max) {
    return { error: `ASN must be between ${range.min} and ${range.max}` };
  }

  return { value };
}

/** UDP port inside the configured link port range. */
export function validatePortInRange(raw: unknown, range: { start: number; end: number }): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < range.start || value > range.end || value < 1 || value > 65535) {
    return { error: `Port must be between ${range.start} and ${range.end}` };
  }

  return { value };
}

export function validateListenPort(raw: unknown): ValidationResult<number | null> {
  if (raw === undefined || raw === null || raw === '') return { value: null };

  return validatePortInRange(raw, { start: 1, end: 65535 });
}

export function validateMtu(raw: unknown): ValidationResult<number | null> {
  if (raw === undefined || raw === null || raw === '') return { value: null };

  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_MIN_MTU || value > INTERCONNECT_MAX_MTU) {
    return { error: `MTU must be between ${INTERCONNECT_MIN_MTU} and ${INTERCONNECT_MAX_MTU}` };
  }

  return { value };
}

export function validateVni(raw: unknown): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_VNI_MIN || value > INTERCONNECT_VNI_MAX) {
    return { error: `VNI must be between ${INTERCONNECT_VNI_MIN} and ${INTERCONNECT_VNI_MAX}` };
  }

  return { value };
}

export function validateGreKey(raw: unknown): ValidationResult<number> {
  const value = toInteger(raw);

  if (value === null || value < INTERCONNECT_GRE_KEY_MIN || value > INTERCONNECT_GRE_KEY_MAX) {
    return { error: 'Invalid GRE key' };
  }

  return { value };
}

/** OSPF area as dotted quad (`0.0.0.0`) or number (normalized to the dotted quad). */
export function validateOspfArea(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null || raw === '') return { value: '0.0.0.0' };

  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d{1,10}$/.test(raw.trim()))) {
    const value = toInteger(raw);

    if (value === null || value > 4_294_967_295) return { error: 'Invalid OSPF area' };

    return { value: bigIntToAddress(BigInt(value), 'ipv4') };
  }

  if (typeof raw === 'string' && isIP(raw.trim()) === 4) return { value: raw.trim() };

  return { error: 'Invalid OSPF area' };
}
