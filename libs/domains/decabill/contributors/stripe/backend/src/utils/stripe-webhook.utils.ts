import type { PaymentStatusUpdate } from '@forepath/decabill/backend/util-contributor-host';

import type { StripeCheckoutSessionPayload, StripePaymentIntentPayload } from '../types/stripe.types';

import { fromStripeAmount } from './stripe-checkout-session.utils';

/** Stripe smallest-unit amount in major units of its currency (2 decimals when Stripe sends no currency). */
export function minorToMajor(
  value: number | null | undefined,
  currency: string | null | undefined,
): number | undefined {
  return value != null && Number.isFinite(value) ? fromStripeAmount(value, currency) : undefined;
}

export function upperCurrency(currency: string | null | undefined): string | undefined {
  return currency?.trim() ? currency.trim().toUpperCase() : undefined;
}

export function eventTime(event: { created?: number }): Date | undefined {
  return typeof event.created === 'number' && Number.isFinite(event.created)
    ? new Date(event.created * 1000)
    : undefined;
}

export function resolveCheckoutSessionStatus(eventType: string): PaymentStatusUpdate['status'] | null {
  switch (eventType) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return 'succeeded';
    case 'checkout.session.async_payment_failed':
      return 'failed';
    case 'checkout.session.expired':
      return 'canceled';
    default:
      return null;
  }
}

export function extractCheckoutSession(data: unknown): StripeCheckoutSessionPayload | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const envelope = data as { object?: StripeCheckoutSessionPayload };

  if (envelope.object && typeof envelope.object === 'object') {
    return envelope.object;
  }

  return data as StripeCheckoutSessionPayload;
}

export function extractPaymentIntentLike(data: unknown): StripePaymentIntentPayload | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const envelope = data as { object?: StripePaymentIntentPayload };

  if (envelope.object && typeof envelope.object === 'object') {
    return envelope.object;
  }

  return data as StripePaymentIntentPayload;
}

export function extractCustomerId(customer: string | { id?: string } | null | undefined): string | undefined {
  if (!customer) {
    return undefined;
  }

  if (typeof customer === 'string') {
    return customer;
  }

  return customer.id;
}

export function extractPaymentMethodId(paymentMethod: string | { id?: string } | null | undefined): string | undefined {
  if (!paymentMethod) {
    return undefined;
  }

  if (typeof paymentMethod === 'string') {
    return paymentMethod;
  }

  return paymentMethod.id;
}

export function extractPaymentMethodFromSession(session: StripeCheckoutSessionPayload): string | undefined {
  const fromPaymentIntent =
    session.payment_intent && typeof session.payment_intent === 'object'
      ? extractPaymentMethodId(session.payment_intent.payment_method)
      : undefined;

  if (fromPaymentIntent) {
    return fromPaymentIntent;
  }

  if (session.setup_intent && typeof session.setup_intent === 'object') {
    return extractPaymentMethodId(session.setup_intent.payment_method);
  }

  return undefined;
}

export function mapPaymentIntentUpdate(event: { type: string; data: unknown }): PaymentStatusUpdate | null {
  const paymentIntent = extractPaymentIntentLike(event.data);

  if (!paymentIntent) {
    return null;
  }

  // Checkout payments are reconciled via checkout.session.*; only auto off-session PIs use this path.
  if (paymentIntent.metadata?.mode !== 'auto') {
    return null;
  }

  const invoiceId = paymentIntent.metadata?.invoiceId;

  if (!invoiceId) {
    return null;
  }

  let status: PaymentStatusUpdate['status'] | null = null;

  if (event.type === 'payment_intent.succeeded') {
    status = 'succeeded';
  } else if (event.type === 'payment_intent.payment_failed') {
    status = 'failed';
  } else if (event.type === 'payment_intent.canceled') {
    status = 'canceled';
  }

  if (!status) {
    return null;
  }

  return {
    invoiceId,
    externalId: paymentIntent.id,
    status,
    amountPaid:
      status === 'succeeded'
        ? minorToMajor(paymentIntent.amount_received ?? paymentIntent.amount, paymentIntent.currency)
        : undefined,
    currency: upperCurrency(paymentIntent.currency),
    occurredAt: eventTime(event as { created?: number }),
    paymentIntentId: paymentIntent.id,
    tenantId: paymentIntent.metadata?.tenantId,
    userId: paymentIntent.metadata?.userId,
    mode: 'auto',
    paymentMethodExternalId: extractPaymentMethodId(paymentIntent.payment_method),
    stripeCustomerId: extractCustomerId(paymentIntent.customer),
  };
}
