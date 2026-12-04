/** Exchange rates outside accounting (`/admin/billing/exchange-rates`, scope `billing:admin`). */

export type ExchangeRateSource = 'ecb' | 'manual';

/** One stored rate: units of `currency` per 1 EUR (ECB convention). Rates are installation-wide. */
export interface ExchangeRate {
  id: string;
  currency: string;
  rateDate: string;
  rate: number | string;
  source: ExchangeRateSource;
  createdByUserId?: string | null;
  createdAt: string;
}

export interface ExchangeRatesPage {
  items: ExchangeRate[];
  total: number;
}

export interface ExchangeRateListParams {
  currency?: string;
  from?: string;
  to?: string;
  /** Free text (currency code, source, date). */
  search?: string;
  /** Currency codes whose name matches the search (comma separated on the wire). */
  searchCodes?: string[];
  limit?: number;
  offset?: number;
}

export interface ExchangeRateInput {
  currency: string;
  rateDate: string;
  /** Units of `currency` per 1 EUR. */
  rate: number;
}

/** A currency used by documents of the request tenant (or its functional currency) with its current rate. */
export interface ExchangeRateCurrencyStatus {
  currency: string;
  documentCount: number;
  /** Latest rate per 1 EUR of at most 14 days before today. */
  rate: number | null;
  rateDate: string | null;
  source: ExchangeRateSource | null;
  hasCurrentRate: boolean;
}

export interface ExchangeRatesOverview {
  functionalCurrency: string;
  currencies: ExchangeRateCurrencyStatus[];
  missingCurrencies: string[];
  latestEcbRateDate: string | null;
  /** Whether the request tenant may set rates and fetch ECB rates. */
  canEdit: boolean;
}

export interface ExchangeRatesFetchResult {
  stored: number;
}
