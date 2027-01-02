export interface EcbRate {
  currency: string;
  date: string;
  /** Units of `currency` per 1 EUR. */
  rate: number;
}

export interface CurrentRate {
  currency: string;
  rate: number;
  rateDate: string;
}
