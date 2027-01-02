import type { AddonInfrastructurePrice } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainAction } from '../types/domain-manager.types';
import type { DomainTldOffer } from '../types/domain-services.types';

/**
 * Cost of the order in EUR; null without a renewal price. The first year is always set: without it, the first price of
 * the plan would apply, which belongs to the cheapest ending.
 */
export function priceOf(offer: DomainTldOffer, action: DomainAction): AddonInfrastructurePrice | null {
  if (offer.renew === null) return null;

  const first = action === 'register' ? offer.register : action === 'transfer' ? offer.transfer : null;

  return { regular: offer.renew, first: first ?? offer.renew };
}

export function toNumeric(value: number | null): string | null {
  return value === null || !Number.isFinite(value) || value < 0 ? null : String(value);
}

export function numberOrNull(value: string | number | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}
