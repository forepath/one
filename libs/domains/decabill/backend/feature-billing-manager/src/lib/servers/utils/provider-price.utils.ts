import type { ServerTypeCatalogOptions } from '@forepath/decabill/backend/util-contributor-host';

import {
  ProviderCatalogUnavailableException,
  ProviderPriceUnavailableException,
  type ProviderServerTypesService,
} from '../../services/provider-server-types.service';

/**
 * Resolves provider infrastructure monthly price (EUR) for a server type id (slug/name).
 * Throws ProviderPriceUnavailableException when the catalog is in another currency and no exchange rate is available
 * (never uses the foreign amount as EUR); `null` when the type or its price is unknown.
 */
export async function resolveServerTypePriceMonthly(
  providerServerTypesService: ProviderServerTypesService,
  providerId: string | null | undefined,
  serverTypeId: string,
  providerDefaults?: Record<string, string>,
  options?: ServerTypeCatalogOptions,
): Promise<number | null> {
  if (!providerId?.trim() || !serverTypeId?.trim()) return null;

  const types = options
    ? await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults, options)
    : await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults);
  const match = types.find((st) => st.id === serverTypeId.trim());

  if (match?.priceUnavailable) {
    throw new ProviderPriceUnavailableException(match.id, match.providerCurrency ?? 'non-EUR');
  }

  return match && isUsablePrice(match.priceMonthly) ? match.priceMonthly : null;
}

/** Providers never give servers away: a price of zero is a catalog error and must not make plans cheaper. */
export function isUsablePrice(price: number | null | undefined): price is number {
  return price != null && Number.isFinite(price) && price > 0;
}

/**
 * Resolves the lowest monthly infrastructure price (EUR) across allowed server types (empty = every type). Types whose
 * price is unavailable (no exchange rate) are left out.
 */
export async function resolveLowestServerTypePriceMonthly(
  providerServerTypesService: ProviderServerTypesService,
  providerId: string | null | undefined,
  allowedServerTypes: string[],
  providerDefaults?: Record<string, string>,
  options?: ServerTypeCatalogOptions,
): Promise<number | null> {
  if (!providerId?.trim()) {
    return null;
  }

  const types = options
    ? await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults, options)
    : await providerServerTypesService.getServerTypes(providerId.trim(), providerDefaults);
  const allowed = new Set(allowedServerTypes);
  let lowest: number | null = null;

  for (const st of types) {
    if ((allowed.size > 0 && !allowed.has(st.id)) || st.priceUnavailable || !isUsablePrice(st.priceMonthly)) continue;

    if (lowest === null || st.priceMonthly < lowest) {
      lowest = st.priceMonthly;
    }
  }

  return lowest;
}

/**
 * Display paths only: no price instead of a failed response when the price needs an exchange rate that does not exist
 * or the provider catalog cannot be read (missing credentials, outage). Never use in paths that charge money.
 */
export function ignoreProviderPriceUnavailable(error: unknown): undefined {
  if (error instanceof ProviderPriceUnavailableException || error instanceof ProviderCatalogUnavailableException) {
    return undefined;
  }

  throw error;
}
