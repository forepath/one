import { normalizeCurrency } from '@forepath/shared/shared/util-currency';

/**
 * Minimum charge amounts of Stripe per presentment currency (major units). Stripe rejects Checkout sessions and
 * payment intents below them. Currencies that are not listed have no Stripe-specific check here (Stripe's own rule is
 * the equivalent of USD 0.50; the EUR rule `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` still applies to every currency).
 *
 * Source: Stripe documentation "Minimum and maximum charge amounts".
 */
export const STRIPE_MINIMUM_CHARGE_AMOUNTS: Readonly<Record<string, number>> = Object.freeze({
  USD: 0.5,
  AED: 2,
  AUD: 0.5,
  BGN: 1,
  BRL: 0.5,
  CAD: 0.5,
  CHF: 0.5,
  CZK: 15,
  DKK: 2.5,
  EUR: 0.5,
  GBP: 0.3,
  HKD: 4,
  HUF: 175,
  INR: 0.5,
  JPY: 50,
  MXN: 10,
  MYR: 2,
  NOK: 3,
  NZD: 0.5,
  PLN: 2,
  RON: 2,
  SEK: 3,
  SGD: 0.5,
  THB: 10,
});

/** Stripe's minimum charge in `currency` (major units); null when no minimum is known for the currency. */
export function stripeMinimumChargeAmount(currency: string | null | undefined): number | null {
  return STRIPE_MINIMUM_CHARGE_AMOUNTS[normalizeCurrency(currency)] ?? null;
}

/** Whether `amount` (major units of `currency`) reaches Stripe's minimum charge (true when no minimum is known). */
export function meetsStripeMinimumCharge(amount: number, currency: string | null | undefined): boolean {
  const minimum = stripeMinimumChargeAmount(currency);

  return minimum === null || amount >= minimum;
}
