import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

/**
 * Catalog items that can carry explicit per-currency prices (`billing_catalog_prices.target_type`). Each type prices
 * one customer-facing EUR field of its item:
 *
 * - `service_plan`: the customer price per billing period (net) that otherwise comes from base price + margins.
 * - `addon`: the addon base price.
 * - `meter`: the meter default unit price (net).
 * - `service_plan_meter` / `service_type_meter` / `addon_meter`: the unit price (net) of the meter override row.
 * - `promotion`: the fixed amount (net) of a fixed-amount promotion.
 * - `inventory_article`: the article sales price (net); the article's own currency is its base, every other currency
 *   (EUR included) may carry an explicit price.
 */
export enum CatalogPriceTargetType {
  SERVICE_PLAN = 'service_plan',
  ADDON = 'addon',
  METER = 'meter',
  SERVICE_PLAN_METER = 'service_plan_meter',
  SERVICE_TYPE_METER = 'service_type_meter',
  ADDON_METER = 'addon_meter',
  PROMOTION = 'promotion',
  INVENTORY_ARTICLE = 'inventory_article',
}

export const CATALOG_PRICE_TARGET_TYPES: readonly CatalogPriceTargetType[] = Object.freeze(
  Object.values(CatalogPriceTargetType),
);

/** Meter unit prices (fractions of the smallest coin are common, e.g. per request). */
const UNIT_PRICE_TARGET_TYPES = new Set<CatalogPriceTargetType>([
  CatalogPriceTargetType.METER,
  CatalogPriceTargetType.SERVICE_PLAN_METER,
  CatalogPriceTargetType.SERVICE_TYPE_METER,
  CatalogPriceTargetType.ADDON_METER,
]);

/** Decimal places stored by `billing_catalog_prices.amount` (and the EUR price columns of the catalog). */
export const CATALOG_PRICE_MAX_DECIMALS = 4;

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
