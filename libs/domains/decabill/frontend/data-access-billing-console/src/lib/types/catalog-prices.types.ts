/**
 * Per-currency catalog prices (plans, addons, meters, meter overrides, fixed-amount promotions). The EUR price stays
 * on the item; other currencies have an explicit price set by hand or are derived from EUR at the ECB rate of the day.
 */

/** Item kinds with per-currency prices (`billing_catalog_prices.target_type`). */
export type CatalogPriceTargetType =
  | 'service_plan'
  | 'addon'
  | 'meter'
  | 'service_plan_meter'
  | 'service_type_meter'
  | 'addon_meter'
  | 'promotion'
  | 'inventory_article'
  | 'shipping_rate'
  | 'shipping_zone'
  | 'project_hourly_rate'
  | 'project_travel_km'
  | 'project_travel_hour'
  | 'employee_hourly_rate'
  // Customer cloud price set (services in the customer's own cloud account).
  | 'service_plan_customer_cloud'
  | 'addon_customer_cloud'
  | 'service_plan_meter_customer_cloud'
  | 'service_type_meter_customer_cloud'
  | 'addon_meter_customer_cloud';

/** Rates of projects and employees: edited like catalog prices, never previewed (no catalog items). */
export const RATE_PRICE_TARGET_TYPES: ReadonlySet<CatalogPriceTargetType> = new Set<CatalogPriceTargetType>([
  'project_hourly_rate',
  'project_travel_km',
  'project_travel_hour',
  'employee_hourly_rate',
]);

/** Explicit price in a currency other than the item's base currency (EUR unless the item says otherwise). */
export interface CatalogPrice {
  currency: string;
  amount: number;
}

/** Effective price in one currency: explicit, derived from EUR, or unavailable (`amount`/`source` null: no rate). */
export interface CatalogCurrencyPrice {
  currency: string;
  amount: number | null;
  source: 'explicit' | 'derived' | null;
  /** Derived only: units of `currency` per 1 EUR. */
  rate?: number;
  rateDate?: string;
}

export interface CatalogPricePreviewParams {
  targetType: CatalogPriceTargetType;
  eurAmount: number;
  /** Item whose explicit prices win (omit for items not saved yet). */
  targetId?: string | null;
  /** Codes in addition to the currencies in use by the tenant. */
  currencies?: readonly string[];
}

export interface CatalogPricePreview {
  eurAmount: number;
  items: CatalogCurrencyPrice[];
}
