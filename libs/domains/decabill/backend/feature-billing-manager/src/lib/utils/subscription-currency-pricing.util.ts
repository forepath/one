import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';

/**
 * Key in the subscription item `configSnapshot` that freezes how a subscription in a currency other than EUR is
 * priced (written at order time, refreshed only by the price-change flows). EUR subscriptions never carry it.
 */
export const BILLING_CURRENCY_PRICING_CONFIG_KEY = 'billingCurrencyPricing';

/**
 * Where the plan price of a non-EUR subscription comes from:
 *
 * - `derived`: the EUR plan price (base + margins, incl. the subscription's server type) × the frozen `rate`.
 * - `explicit`: the plan's explicit price in the currency (`amount`, frozen) for the plan's default configuration;
 *   another server type adds its EUR difference × `rate`.
 * - `fixed`: a negotiated price (offer line) for the configuration with the EUR infrastructure base `eurBase`; later
 *   server type changes add their EUR difference × `rate`.
 */
export type SubscriptionCurrencyPricingSource = 'derived' | 'explicit' | 'fixed';

export interface SubscriptionCurrencyPricingSnapshot {
  /** ISO 4217 code (upper-case) the amounts are in (the subscription currency). */
  currency: string;
  source: SubscriptionCurrencyPricingSource;
  /** Units of `currency` per 1 EUR, frozen at order time / the last price change; null when none was needed. */
  rate: number | null;
  /** Date of `rate` (YYYY-MM-DD). */
  rateDate: string | null;
  /** explicit / fixed: price per billing period (net, in `currency`) of the plan part (without addons). */
  amount?: number;
  /** fixed: EUR infrastructure base price `amount` refers to. */
  eurBase?: number | null;
}

/** Whether `currency` is EUR (or missing, which means EUR). */
export function isEurCurrency(currency: string | null | undefined): boolean {
  return normalizeCurrency(currency) === DEFAULT_CURRENCY;
}

function finiteOrNull(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value;

  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
}

/** Reads a stored snapshot (null when absent or malformed). */
export function parseSubscriptionCurrencyPricing(value: unknown): SubscriptionCurrencyPricingSnapshot | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const source = raw['source'];

  if (source !== 'derived' && source !== 'explicit' && source !== 'fixed') {
    return null;
  }

  if (typeof raw['currency'] !== 'string' || !raw['currency'].trim()) {
    return null;
  }

  const snapshot: SubscriptionCurrencyPricingSnapshot = {
    currency: normalizeCurrency(raw['currency']),
    source,
    rate: finiteOrNull(raw['rate']),
    rateDate: typeof raw['rateDate'] === 'string' ? raw['rateDate'] : null,
  };
  const amount = finiteOrNull(raw['amount']);

  if (amount !== null) {
    snapshot.amount = amount;
  }

  if ('eurBase' in raw) {
    snapshot.eurBase = finiteOrNull(raw['eurBase']);
  }

  if (source !== 'derived' && snapshot.amount === undefined) {
    return null;
  }

  if (source === 'derived' && snapshot.rate === null) {
    return null;
  }

  return snapshot;
}

/** The pricing snapshot of a subscription: the first of its items that carries one (like `billingBasePrice`). */
export function extractSubscriptionCurrencyPricing(
  items: Array<{ configSnapshot?: Record<string, unknown> | null }>,
): SubscriptionCurrencyPricingSnapshot | null {
  for (const item of items) {
    const snapshot = parseSubscriptionCurrencyPricing(item.configSnapshot?.[BILLING_CURRENCY_PRICING_CONFIG_KEY]);

    if (snapshot) {
      return snapshot;
    }
  }

  return null;
}

/** `configSnapshot` with the pricing snapshot set (EUR / null: unchanged copy without the key). */
export function withSubscriptionCurrencyPricing(
  configSnapshot: Record<string, unknown> | null | undefined,
  snapshot: SubscriptionCurrencyPricingSnapshot | null,
): Record<string, unknown> {
  const next = { ...(configSnapshot ?? {}) };

  if (snapshot) {
    next[BILLING_CURRENCY_PRICING_CONFIG_KEY] = { ...snapshot };
  }

  return next;
}
