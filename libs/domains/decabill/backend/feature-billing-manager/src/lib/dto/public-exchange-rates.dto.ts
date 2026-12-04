/** One rate: units of `currency` per 1 EUR, from the rate of `rateDate` (at most 14 days old). */
export interface PublicExchangeRateDto {
  currency: string;
  rate: number;
  rateDate: string;
}

/** `GET /public/exchange-rates`: EUR first (rate 1), then every known currency with a current rate. */
export interface PublicExchangeRatesDto {
  base: 'EUR';
  /** Tenant default customer currency (`BILLING_DEFAULT_CURRENCY`, EUR when unset). */
  defaultCurrency: string;
  rates: PublicExchangeRateDto[];
}
