/** `ecb` is the reference rate of the European Central Bank, `manual` a rate that someone set. */
export type ExchangeRateSource = 'ecb' | 'manual';

export interface FxRate {
  /** Units of the converted currency per 1 target currency. */
  rate: number;
  rateDate: string;
  source: ExchangeRateSource;
}

/** Amount that could not be converted (no rate of at most 14 days before its date). */
export interface FxUnconverted {
  currency: string;
  amount: number;
}

export interface FxConversion {
  /** Units of document currency per 1 functional currency. */
  rate: number;
  functionalAmount: number;
  rateDate: string;
  source: ExchangeRateSource | 'identity';
}

/** An amount of a document. `date` is the day whose rate counts (YYYY-MM-DD). */
export interface DatedAmount {
  amount: number | string | null;
  currency: string | null;
  date: string;
}

/**
 * Converts many amounts into one currency and looks up each rate once. An amount without a rate becomes `null` and is
 * collected in `unconverted`, so that a report can leave it out and say so.
 */
export interface FxBatch {
  /** Target currency (ISO 4217). */
  readonly currency: string;
  convert(amount: number, currency: string | null | undefined, date: string): Promise<number | null>;
  /** Sum of the converted amounts. The others are left out and collected. */
  sum(items: Iterable<DatedAmount>): Promise<number>;
  /** Amounts left out, by currency. */
  unconverted(): FxUnconverted[];
}

/** A stored rate: units of `currency` per 1 EUR. */
export interface ExchangeRate {
  id: string;
  currency: string;
  rateDate: string;
  rate: number | string;
  source: ExchangeRateSource;
  createdByUserId?: string | null;
  /** Text in the answers of the API. */
  createdAt: Date | string;
}

export interface ExchangeRateFilter {
  currency?: string;
  from?: string;
  to?: string;
  /** Matches the currency code, the source or the date (text); `searchCodes` widen it by currency. */
  search?: string;
  searchCodes?: string[];
  limit: number;
  offset: number;
}

export interface ExchangeRatePage {
  items: ExchangeRate[];
  total: number;
}

/** Currency used by documents of the tenant (or its functional currency) with its current rate. */
export interface ExchangeRateCurrencyStatus {
  currency: string;
  /** Number of documents (invoices, supplier invoices, offers, projects) of the tenant in this currency. */
  documentCount: number;
  /** Latest rate (units per 1 EUR) of at most 14 days before today, `null` when there is none. */
  rate: number | null;
  rateDate: string | null;
  source: ExchangeRateSource | null;
  hasCurrentRate: boolean;
}

export interface ExchangeRatesOverview {
  /** Functional currency of the tenant. */
  functionalCurrency: string;
  /** Currencies other than EUR used by documents of the tenant, plus a non-EUR functional currency. */
  currencies: ExchangeRateCurrencyStatus[];
  /** Currencies of `currencies` without a current rate. */
  missingCurrencies: string[];
  /** Date of the latest stored ECB rate (installation-wide), `null` when none was fetched yet. */
  latestEcbRateDate: string | null;
  /** Whether the tenant may set manual rates and fetch ECB rates (rates are installation-wide). */
  canEdit: boolean;
}

/** One rate: units of `currency` per 1 EUR, from the rate of `rateDate` (at most 14 days old). */
export interface PublicExchangeRate {
  currency: string;
  rate: number;
  rateDate: string;
}

/** EUR first (rate 1), then every known currency with a current rate. */
export interface PublicExchangeRates {
  base: 'EUR';
  /** Currency of customers of the tenant who have not chosen one. */
  defaultCurrency: string;
  rates: PublicExchangeRate[];
}
