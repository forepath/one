/** `billing_invoice_line_items.line_kind` of the shipping charge (lines without a kind are regular lines). */
export const SHIPPING_LINE_KIND = 'shipping';

/** `billing_open_positions.adjustment_kind` of the one-time shipping charge of a plan that ships goods. */
export const SHIPPING_ADJUSTMENT_KIND = 'shipping';

/** Idempotency key of a subscription's shipping charge (`billing_open_positions.source_ref`). */
export function subscriptionShippingSourceRef(subscriptionId: string): string {
  return `shipping:subscription:${subscriptionId}`;
}

/** Invoice line description of the shipping charge (customer-facing, English like the other generated lines). */
export const SHIPPING_LINE_DESCRIPTION = 'Shipping';

/** Limits of the admin configuration. */
export const SHIPPING_MAX_ZONES = 100;
export const SHIPPING_MAX_RATES_PER_ZONE = 50;

/**
 * Outcome of a shipping quote:
 *
 * - `not_configured`: the tenant has no active shipping zone, goods ship without a charge (as before shipping costs).
 * - `free`: a zone covers the destination and the goods reach its free-shipping threshold.
 * - `charged`: `net` is charged.
 * - `unavailable`: goods cannot be shipped there (no zone for the country, too heavy for every rate, or no price in
 *   the currency); `reason` says which.
 */
export type ShippingQuoteStatus = 'not_configured' | 'free' | 'charged' | 'unavailable';

export type ShippingUnavailableReason = 'country' | 'weight' | 'currency';
