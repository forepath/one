import { BadRequestException } from '@nestjs/common';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import type { InvoiceEntity } from '../entities/invoice.entity';

export function assertDraftEditable(invoice: InvoiceEntity): void {
  if (invoice.status !== InvoiceStatus.DRAFT) {
    throw new BadRequestException('Only draft invoices can be modified');
  }
}

/** Whether an invoice is a draft held for an accepted offer (`delayed` / `manual` invoicing). */
export function isOfferHeldDraft(invoice: Pick<InvoiceEntity, 'status' | 'offerId'>): boolean {
  return invoice.status === InvoiceStatus.DRAFT && Boolean(invoice.offerId);
}

/**
 * Drafts held for an accepted offer are locked: their lines match what the customer accepted. They are only issued
 * or get a new release date (on the offer).
 */
export function assertNotOfferHeldDraft(invoice: Pick<InvoiceEntity, 'status' | 'offerId'>): void {
  if (isOfferHeldDraft(invoice)) {
    throw new BadRequestException(
      'Invoices held for an accepted offer are locked; issue them or move their release date on the offer',
    );
  }
}
