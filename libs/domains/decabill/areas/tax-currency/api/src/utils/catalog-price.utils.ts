import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

import {
  CATALOG_PRICE_MAX_DECIMALS,
  CATALOG_PRICE_TARGET_TYPES,
  type CatalogPriceTargetType,
  UNIT_PRICE_TARGET_TYPES,
} from '../constants/catalog-price.constants';

export function isCatalogPriceTargetType(value: unknown): value is CatalogPriceTargetType {
  return typeof value === 'string' && (CATALOG_PRICE_TARGET_TYPES as readonly string[]).includes(value);
}

/**
 * Decimal places of a catalog price in `currency`: the currency's minor units (EUR/USD 2, JPY 0, KWD 3); meter unit
 * prices keep two more places (like the EUR unit prices with 4 decimals), at most `CATALOG_PRICE_MAX_DECIMALS`.
 * Derived prices are rounded to it and explicit prices may not have more.
 */
export function catalogPriceDecimals(targetType: CatalogPriceTargetType, currency: string): number {
  const minor = currencyMinorUnits(currency);

  return Math.min(CATALOG_PRICE_MAX_DECIMALS, UNIT_PRICE_TARGET_TYPES.has(targetType) ? minor + 2 : minor);
}

/** Rounds half away from zero to `decimals` places (avoids binary artefacts such as 1.005 → 1.00). */
export function roundToDecimals(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const scaled = Math.round(Number((Math.abs(value) * factor).toPrecision(15)));

  return (value < 0 ? -scaled : scaled) / factor || 0;
}

/** Whether two lists of explicit prices are the same (order ignored). */
export function sameCatalogPrices(
  a: ReadonlyArray<{ currency: string; amount: number }>,
  b: ReadonlyArray<{ currency: string; amount: number }>,
): boolean {
  if (a.length !== b.length) {
    return false;
  }

  const byCurrency = new Map(a.map((price) => [price.currency, Number(price.amount)]));

  return b.every((price) => byCurrency.get(price.currency) === Number(price.amount));
}
