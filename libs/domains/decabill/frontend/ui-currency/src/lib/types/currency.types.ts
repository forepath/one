export interface CurrencyOption {
  code: string;
  name: string;
  /** Text of the field and the option: `USD US Dollar`. */
  label: string;
}

/** Amount that a report left out because no exchange rate exists, in its own currency. */
export interface FxUnconvertedAmount {
  currency: string;
  amount: number;
}
