import { DeliverableDocumentType } from '@decabill/output-api';

interface AuditReference {
  invoiceId?: string;
  offerId?: string;
}

const { OFFER, ORDER_CONFIRMATION, DUNNING_NOTICE } = DeliverableDocumentType;

/** What the audit log of a job points to. Everything but offers and dunning notices is written as an invoice. */
export function referenceOfJob(type: string | null | undefined, id: string | null | undefined): AuditReference {
  if (type === DUNNING_NOTICE || !id) return {};

  return type === OFFER ? { offerId: id } : { invoiceId: id };
}

/** What the audit log of a letter points to. Differs from the one of jobs for order confirmations. */
export function referenceOfLetter(type: DeliverableDocumentType, id: string): AuditReference {
  if (type === DUNNING_NOTICE) return {};

  return type === OFFER || type === ORDER_CONFIRMATION ? { offerId: id } : { invoiceId: id };
}
