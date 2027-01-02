import type { EurLimitsApi } from '@decabill/tax-currency-api';

import { getMinCheckoutPaymentAmount } from '../constants/payment-amount.constants';

/** Limits in EUR without exchange rates: amounts are compared as they are, and there are no fees in other currencies. */
export const unconvertedEurLimits: EurLimitsApi = {
  toEurForComparison: async (amount) => Number(amount),
  toEurForComparisonSync: (amount) => Number(amount),
  prime: async () => undefined,
  meetsMinCheckoutPayment: async (amount) => Number(amount) >= getMinCheckoutPaymentAmount(),
  meetsMinCheckoutPaymentSync: (amount) => Number(amount) >= getMinCheckoutPaymentAmount(),
  minCheckoutPaymentIn: async () => getMinCheckoutPaymentAmount(),
  eurToCurrency: async (eurAmount, currency) =>
    (currency?.trim() || 'EUR').toUpperCase() === 'EUR'
      ? (Math.sign(eurAmount) * Math.round(Math.abs(eurAmount) * 100)) / 100
      : null,
};
