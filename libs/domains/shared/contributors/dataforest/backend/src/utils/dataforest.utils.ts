import { type CloudServerStatus, roundPrice, toResourceName } from '@forepath/shared/backend/util-cloud-providers';

import { MAX_NAME_LENGTH, MIN_NAME_LENGTH } from '../constants/dataforest.constants';
import type { DataforestAction, DataforestCapacity, DataforestError, DataforestSeed } from '../types/dataforest.types';

export function readError(body: unknown): { message?: string; code?: string } {
  const { code, message, details } = (body ?? {}) as DataforestError;
  const fields = Array.isArray(details)
    ? details
        .map((detail) => detail?.message)
        .filter(Boolean)
        .join('; ')
    : '';

  return { code, message: fields ? `${message}: ${fields}` : message };
}

export function isAvailable(capacity: DataforestCapacity | undefined): boolean {
  return capacity?.capacity_status === 'available';
}

export function isFailed({ status }: DataforestAction): boolean {
  return status === 'failed' || status === 'canceled';
}

export function sumPrices(
  server: string | undefined,
  address: string | undefined,
  decimals: number,
): number | undefined {
  // Both parts are billed: a price without one of them would be too low.
  if (!server?.trim() || !address?.trim()) {
    return undefined;
  }

  const sum = Number(server) + Number(address);

  return Number.isFinite(sum) && sum > 0 ? roundPrice(sum, decimals) : undefined;
}

export function toSeedName(name: string): string {
  const seedName = toResourceName(name, MAX_NAME_LENGTH);

  return seedName.length < MIN_NAME_LENGTH ? `server-${seedName}` : seedName;
}

export function mapStatus({ state, active_action: action }: DataforestSeed): CloudServerStatus {
  switch (action?.type) {
    case 'seed.create':
    case 'seed.rebuild':
      return 'initializing';
    case 'seed.destroy':
      return 'deleting';
    case 'seed.resize':
    case 'seed.restore':
      return 'migrating';
    case 'seed.start':
    case 'seed.reboot':
    case 'seed.reset':
      return 'starting';
    case 'seed.stop':
    case 'seed.shutdown':
      return 'stopping';
  }

  switch (state) {
    case 'running':
      return 'running';
    case 'stopped':
      return 'off';
    case 'processing':
      return 'initializing';
    default:
      return 'unknown';
  }
}
