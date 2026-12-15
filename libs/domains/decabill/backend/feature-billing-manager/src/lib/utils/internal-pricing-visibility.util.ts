import { isAdministrativeRole } from '@forepath/identity/backend';

import type { RequestWithUser } from './billing-access.utils';
import { getUserFromRequest } from './billing-access.utils';

/**
 * Commercial internals (provider base price, margins, per-period plan articles) are for administrators only.
 * Customers get final prices (`customerPrice`) computed by the server instead.
 */
export const INTERNAL_PRICING_KEYS = ['basePrice', 'marginPercent', 'marginFixed'] as const;

/** Admins, managers and the static API key (full access) see internal pricing; customers and anonymous callers do not. */
export function canViewInternalPricing(req: RequestWithUser | undefined): boolean {
  if (!req) {
    return false;
  }

  const user = getUserFromRequest(req);

  return user.isApiKeyAuth || isAdministrativeRole(user.userRole);
}

/**
 * Keys of a plan's `providerConfigDefaults` the customer order UI reads (preselected server type, location and OS image). Every
 * other key (provisioning options, script ids, addon lists, provider specific settings) is admin-only.
 */
export const CUSTOMER_VISIBLE_PROVIDER_CONFIG_DEFAULT_KEYS = [
  'serverType',
  'serverTypeByProvider',
  'geographyByProvider',
  'region',
  'location',
  'osImage',
  'osImageByProvider',
] as const;

/** Customer view of a plan's provider config defaults: only the keys the order UI preselects from. */
export function customerVisibleProviderConfigDefaults(
  defaults: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  if (!defaults) {
    return out;
  }

  for (const key of CUSTOMER_VISIBLE_PROVIDER_CONFIG_DEFAULT_KEYS) {
    if (defaults[key] !== undefined) {
      out[key] = defaults[key];
    }
  }

  return out;
}

/** Shallow copy without the internal pricing keys (pricing snapshots, pricing previews). */
export function withoutInternalPricing<T extends Record<string, unknown>>(
  value: T,
): Omit<T, (typeof INTERNAL_PRICING_KEYS)[number]> {
  const copy: Record<string, unknown> = { ...value };

  for (const key of INTERNAL_PRICING_KEYS) {
    delete copy[key];
  }

  return copy as Omit<T, (typeof INTERNAL_PRICING_KEYS)[number]>;
}
