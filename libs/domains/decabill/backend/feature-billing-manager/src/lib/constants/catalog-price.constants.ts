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
 * - `shipping_rate`: the price (net) of a shipping rate; its zone's currency is the base, every other currency (EUR
 *   included) may carry an explicit price.
 * - `shipping_zone`: the free-shipping threshold (net goods value) of a shipping zone; same base rule as its rates.
 * - `project_hourly_rate` / `project_travel_km` / `project_travel_hour`: the hourly rate and the travel prices (per km,
 *   per hour driven) of a project; the project currency is the base, every other currency (EUR included) may carry an
 *   explicit rate. Not catalog items: never part of the catalog price preview.
 * - `employee_hourly_rate`: the internal hourly cost rate of an employee profile (admin-only HR data); the profile's
 *   rate currency is the base. Not part of the catalog price preview either.
 * - `*_customer_cloud`: the same field of the customer cloud price set (services run in the customer's own cloud
 *   account, custom pricing): plan period price, addon base price and meter override unit prices.
 * - `*_setup` / `*_first`: the setup fee and the price of the first interval of a plan (customer price per billing
 *   period) or add-on (base price).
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
  SHIPPING_RATE = 'shipping_rate',
  SHIPPING_ZONE = 'shipping_zone',
  PROJECT_HOURLY_RATE = 'project_hourly_rate',
  PROJECT_TRAVEL_KM = 'project_travel_km',
  PROJECT_TRAVEL_HOUR = 'project_travel_hour',
  EMPLOYEE_HOURLY_RATE = 'employee_hourly_rate',
  SERVICE_PLAN_CUSTOMER_CLOUD = 'service_plan_customer_cloud',
  ADDON_CUSTOMER_CLOUD = 'addon_customer_cloud',
  SERVICE_PLAN_METER_CUSTOMER_CLOUD = 'service_plan_meter_customer_cloud',
  SERVICE_TYPE_METER_CUSTOMER_CLOUD = 'service_type_meter_customer_cloud',
  ADDON_METER_CUSTOMER_CLOUD = 'addon_meter_customer_cloud',
  SERVICE_PLAN_SETUP = 'service_plan_setup',
  SERVICE_PLAN_FIRST = 'service_plan_first',
  ADDON_SETUP = 'addon_setup',
  ADDON_FIRST = 'addon_first',
  SERVICE_PLAN_SETUP_CUSTOMER_CLOUD = 'service_plan_setup_customer_cloud',
  SERVICE_PLAN_FIRST_CUSTOMER_CLOUD = 'service_plan_first_customer_cloud',
  ADDON_SETUP_CUSTOMER_CLOUD = 'addon_setup_customer_cloud',
  ADDON_FIRST_CUSTOMER_CLOUD = 'addon_first_customer_cloud',
}

/** Customer cloud price target of a standard target (same item, customer cloud price set). */
export const CUSTOMER_CLOUD_CATALOG_TARGET: Partial<Record<CatalogPriceTargetType, CatalogPriceTargetType>> = {
  [CatalogPriceTargetType.SERVICE_PLAN]: CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.ADDON]: CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.SERVICE_PLAN_METER]: CatalogPriceTargetType.SERVICE_PLAN_METER_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.SERVICE_TYPE_METER]: CatalogPriceTargetType.SERVICE_TYPE_METER_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.ADDON_METER]: CatalogPriceTargetType.ADDON_METER_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.SERVICE_PLAN_SETUP]: CatalogPriceTargetType.SERVICE_PLAN_SETUP_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.SERVICE_PLAN_FIRST]: CatalogPriceTargetType.SERVICE_PLAN_FIRST_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.ADDON_SETUP]: CatalogPriceTargetType.ADDON_SETUP_CUSTOMER_CLOUD,
  [CatalogPriceTargetType.ADDON_FIRST]: CatalogPriceTargetType.ADDON_FIRST_CUSTOMER_CLOUD,
};

/** Targets priced in their own base currency: an explicit EUR price is allowed for them (the database agrees). */
export const CATALOG_PRICE_OWN_BASE_TARGET_TYPES: ReadonlySet<CatalogPriceTargetType> = new Set([
  CatalogPriceTargetType.INVENTORY_ARTICLE,
  CatalogPriceTargetType.SHIPPING_RATE,
  CatalogPriceTargetType.SHIPPING_ZONE,
  CatalogPriceTargetType.PROJECT_HOURLY_RATE,
  CatalogPriceTargetType.PROJECT_TRAVEL_KM,
  CatalogPriceTargetType.PROJECT_TRAVEL_HOUR,
  CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
]);

/** Rates of projects and employees: stored like catalog prices, but no catalog items (no preview, no price changes). */
export const RATE_PRICE_TARGET_TYPES: ReadonlySet<CatalogPriceTargetType> = new Set([
  CatalogPriceTargetType.PROJECT_HOURLY_RATE,
  CatalogPriceTargetType.PROJECT_TRAVEL_KM,
  CatalogPriceTargetType.PROJECT_TRAVEL_HOUR,
  CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
]);

export const CATALOG_PRICE_TARGET_TYPES: readonly CatalogPriceTargetType[] = Object.freeze(
  Object.values(CatalogPriceTargetType),
);

/** Target types the catalog price preview accepts (catalog items only; project and employee rates are excluded). */
export const CATALOG_PRICE_PREVIEW_TARGET_TYPES: readonly CatalogPriceTargetType[] = Object.freeze(
  CATALOG_PRICE_TARGET_TYPES.filter((type) => !RATE_PRICE_TARGET_TYPES.has(type)),
);

/** Meter unit prices (fractions of the smallest coin are common, e.g. per request). */
const UNIT_PRICE_TARGET_TYPES = new Set<CatalogPriceTargetType>([
  CatalogPriceTargetType.METER,
  CatalogPriceTargetType.SERVICE_PLAN_METER,
  CatalogPriceTargetType.SERVICE_TYPE_METER,
  CatalogPriceTargetType.ADDON_METER,
  CatalogPriceTargetType.SERVICE_PLAN_METER_CUSTOMER_CLOUD,
  CatalogPriceTargetType.SERVICE_TYPE_METER_CUSTOMER_CLOUD,
  CatalogPriceTargetType.ADDON_METER_CUSTOMER_CLOUD,
  // Prices per kilometre (e.g. 0.305) like meter unit prices.
  CatalogPriceTargetType.PROJECT_TRAVEL_KM,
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
