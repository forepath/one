/**
 * When the standard / article lines of an accepted offer are invoiced. Plan lines (subscriptions), project lines and
 * lines billed to open positions follow their own billing and are not affected.
 *
 * - `immediate`: the invoice is issued (and emailed) on acceptance, as before
 * - `delayed`: a draft invoice is held and issued automatically `invoiceDelayDays` after fulfillment
 * - `manual`: a draft invoice is held until an admin issues it
 *
 * Held drafts are locked: their lines match the accepted offer; admins can only issue them or move the release date.
 */
export enum OfferInvoicingMode {
  IMMEDIATE = 'immediate',
  DELAYED = 'delayed',
  MANUAL = 'manual',
}

export const OFFER_INVOICING_MODES = Object.values(OfferInvoicingMode);

/** Default `BILLING_OFFER_INVOICING_MODE`: unchanged behaviour (invoice on acceptance). */
export const OFFER_INVOICING_MODE_FALLBACK = OfferInvoicingMode.IMMEDIATE;

/** Default `BILLING_OFFER_INVOICE_DELAY_DAYS`. */
export const OFFER_INVOICE_DELAY_DAYS_FALLBACK = 14;

export const OFFER_INVOICE_DELAY_DAYS_MIN = 1;

export const OFFER_INVOICE_DELAY_DAYS_MAX = 365;

export function isOfferInvoicingMode(value: unknown): value is OfferInvoicingMode {
  return typeof value === 'string' && (OFFER_INVOICING_MODES as string[]).includes(value);
}
