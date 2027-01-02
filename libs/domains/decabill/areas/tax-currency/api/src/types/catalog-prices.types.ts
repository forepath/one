/** Explicit price as stored (`billing_catalog_prices`). */
export interface CatalogPriceDto {
  currency: string;
  amount: number;
}

/**
 * Effective price of an item in one currency: `explicit` (set by hand) or `derived` (EUR price × ECB rate of today).
 * `amount` and `source` are `null` when the price would be derived but no exchange rate exists.
 */
export interface CatalogCurrencyPriceDto {
  currency: string;
  amount: number | null;
  source: 'explicit' | 'derived' | null;
  /** Derived only: units of `currency` per 1 EUR. */
  rate?: number;
  /** Derived only: date of the rate (YYYY-MM-DD). */
  rateDate?: string;
}

/** Explicit prices and the effective price per currency of one catalog item (admin responses). */
export interface CatalogPriceViews {
  prices: CatalogPriceDto[];
  currencyPrices: CatalogCurrencyPriceDto[];
}

export interface CatalogPriceViewItem {
  targetId: string;
  /** Canonical EUR amount of the item (`null`: no price, e.g. an addon without base price). */
  eurAmount: number | null;
}

/** Where a price in a currency comes from. */
export type CurrencyPriceSource = 'eur' | 'explicit' | 'derived';

export interface CurrencyPrice {
  /** Net amount in `currency` (derived amounts rounded, see `catalogPriceDecimals`). */
  amount: number;
  /** ISO 4217 code (upper-case). */
  currency: string;
  /** `eur`: EUR price unchanged; `explicit`: price set by hand; `derived`: EUR price × ECB rate. */
  source: CurrencyPriceSource;
  /** Derived only: units of `currency` per 1 EUR. */
  rate?: number;
  /** Derived only: date of the rate used (YYYY-MM-DD). */
  rateDate?: string;
}

export interface CurrencyPricingOptions<Manager = unknown> {
  /** Date of the rate (default: today in the accounting timezone). */
  date?: Date | string;
  manager?: Manager;
}

export interface CurrencyPricingBatchOptions<Manager = unknown> extends CurrencyPricingOptions<Manager> {
  /** Return `null` for items without a rate instead of throwing (lists that mark such items unavailable). */
  allowMissing?: boolean;
}

export interface CurrencyPricingItem {
  /** Catalog item id (null: no explicit price lookup, always derived). */
  targetId: string | null;
  /** Canonical EUR amount of the item. */
  eurAmount: number;
}
