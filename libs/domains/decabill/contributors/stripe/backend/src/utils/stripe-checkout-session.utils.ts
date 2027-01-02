import type {
  CreateCheckoutSessionParams,
  CreateSetupSessionParams,
} from '@forepath/decabill/backend/util-contributor-host';
import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

import type {
  StripeCheckoutSessionBuildOptions,
  StripeCheckoutSessionParams,
  StripeSetupSessionParams,
} from '../types/stripe.types';

/**
 * Zero-decimal ISO currencies that Stripe still expects as two-decimal amounts (×100) for backward compatibility; the
 * amount must be a whole unit (divisible by 100).
 */
const STRIPE_TWO_DECIMAL_ZERO_DECIMAL_CURRENCIES = new Set(['ISK', 'UGX']);

/** Stripe amount factor (major to smallest unit) and the step the smallest-unit amount has to be a multiple of. */
function stripeAmountScale(currency: string | null | undefined): { factor: number; step: number } {
  const code = (currency || 'EUR').trim().toUpperCase();

  if (STRIPE_TWO_DECIMAL_ZERO_DECIMAL_CURRENCIES.has(code)) {
    return { factor: 100, step: 100 };
  }

  const units = currencyMinorUnits(code);

  if (units === 0) {
    return { factor: 1, step: 1 };
  }

  if (units === 3) {
    // Stripe: three-decimal amounts must end in 0 (e.g. 5.124 KWD → 5120), so they are rounded to 10 minor units.
    return { factor: 1000, step: 10 };
  }

  return { factor: 10 ** units, step: 1 };
}

/**
 * Major-unit amount as Stripe's integer amount in the smallest currency unit: ×100 for two-decimal currencies (EUR,
 * USD …), ×1 for zero-decimal ones (JPY, KRW …), ×1000 rounded to the nearest 10 for three-decimal ones (BHD, KWD,
 * JOD, OMR, TND, IQD, LYD), whole units ×100 for ISK / UGX.
 */
export function toStripeAmount(amount: number, currency: string | null | undefined): number {
  const { factor, step } = stripeAmountScale(currency);

  return Math.round((amount * factor) / step) * step;
}

/** Stripe integer amount (smallest currency unit) in major units of `currency`. */
export function fromStripeAmount(value: number, currency: string | null | undefined): number {
  return value / stripeAmountScale(currency).factor;
}

export function buildStripeCheckoutSessionCreateParams(
  params: CreateCheckoutSessionParams,
  options: StripeCheckoutSessionBuildOptions,
): StripeCheckoutSessionParams {
  return {
    mode: 'payment',
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    client_reference_id: params.invoiceId,
    metadata: params.metadata,
    line_items: [
      {
        price_data: {
          currency: params.currency.toLowerCase(),
          unit_amount: toStripeAmount(params.amount, params.currency),
          product_data: {
            name: `Invoice ${params.metadata.invoiceNumber ?? params.invoiceId}`,
          },
        },
        quantity: 1,
      },
    ],
    payment_intent_data: {
      setup_future_usage: 'off_session',
      metadata: params.metadata,
    },
    ...(params.stripeCustomerId
      ? { customer: params.stripeCustomerId }
      : params.customerEmail
        ? { customer_email: params.customerEmail }
        : {}),
    ...(options.fraudProtectionEnabled
      ? {
          payment_method_options: {
            card: {
              request_three_d_secure: 'automatic',
            },
          },
        }
      : {}),
  };
}

export function buildStripeSetupSessionCreateParams(params: CreateSetupSessionParams): StripeSetupSessionParams {
  return {
    mode: 'setup',
    currency: params.currency.toLowerCase(),
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    metadata: params.metadata,
    setup_intent_data: {
      metadata: params.metadata,
    },
    ...(params.stripeCustomerId
      ? { customer: params.stripeCustomerId }
      : params.customerEmail
        ? { customer_email: params.customerEmail }
        : {}),
  };
}
