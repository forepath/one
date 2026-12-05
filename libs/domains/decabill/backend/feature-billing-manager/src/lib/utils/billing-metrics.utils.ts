import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';

/** Meter of the Decabill domain metrics (gauges and counters). */
export const DECABILL_METER_NAME = 'forepath.decabill';

/** Event counters record enum labels only (never customer data, document numbers or promotion codes). */
function recordBillingEvent(counterName: string, labels: Record<string, string>, tenantId?: string): void {
  incrementCounter(DECABILL_METER_NAME, counterName, { tenant_id: tenantId ?? getTenantIdOrDefault(), ...labels });
}

export type BillingPaymentOutcome = 'initiated' | 'succeeded' | 'failed' | 'canceled';

/** `decabill.payments{outcome,processor,mode}`; `processor` is a registered processor type, `mode` auto or checkout. */
export function recordPaymentEvent(outcome: BillingPaymentOutcome, processor: string, mode: string | undefined): void {
  recordBillingEvent('decabill.payments', {
    outcome,
    processor,
    mode: mode === 'auto' ? 'auto' : 'checkout',
  });
}

/** Issued customer documents: invoices, void documents (cancellations) and partial credit documents. */
export type BillingIssuedDocumentType = 'invoice' | 'void_document' | 'credit_document';

/** `decabill.invoices.issued{document_type}`. */
export function recordDocumentIssued(documentType: BillingIssuedDocumentType): void {
  recordBillingEvent('decabill.invoices.issued', { document_type: documentType });
}

/** `decabill.offers.transitions{to_status}` (offer status enum value). */
export function recordOfferTransition(toStatus: string): void {
  recordBillingEvent('decabill.offers.transitions', { to_status: toStatus });
}

/** `decabill.spooler.jobs_finished{outcome}` with the final job status (completed, failed, cancelled). */
export function recordSpoolJobFinished(outcome: string, tenantId?: string): void {
  recordBillingEvent('decabill.spooler.jobs_finished', { outcome }, tenantId);
}

/** `decabill.postal.letters_submitted{provider_type}` (registered postal provider type). */
export function recordPostalLetterSubmitted(providerType: string): void {
  recordBillingEvent('decabill.postal.letters_submitted', { provider_type: providerType });
}

/** `decabill.promotions.redeemed` (no promotion code or id label). */
export function recordPromotionRedeemed(): void {
  recordBillingEvent('decabill.promotions.redeemed', {});
}

/** `decabill.datev_exports{outcome,scope}`. */
export function recordDatevExport(outcome: 'completed' | 'failed', scope: string): void {
  recordBillingEvent('decabill.datev_exports', { outcome, scope });
}
