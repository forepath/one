import type { ExchangeRateFilter } from '@decabill/tax-currency-api';

export type ExchangeRateQuery = Partial<ExchangeRateFilter>;

export interface ExchangeRateInput {
  currency: string;
  rateDate: string;
  /** Units of `currency` per 1 EUR. */
  rate: number;
}

/** Values of the form, which can be incomplete. */
export interface ExchangeRateForm {
  currency: string;
  rateDate: string;
  rate: number | string | null;
}

export interface FetchedRates {
  stored: number;
}
