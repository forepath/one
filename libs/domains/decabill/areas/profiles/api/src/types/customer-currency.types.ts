import type { CUSTOMER_CURRENCY_BLOCKERS } from '../constants/profiles.constants';

export type CustomerCurrencyBlockerReason = (typeof CUSTOMER_CURRENCY_BLOCKERS)[number];

/** Open business that keeps the currency of a customer fixed. */
export interface CustomerCurrencyBlocker {
  reason: CustomerCurrencyBlockerReason;
  count: number;
}
