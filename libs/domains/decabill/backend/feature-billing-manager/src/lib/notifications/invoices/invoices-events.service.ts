import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import type { SettlementNotificationContext, DocumentSentContext } from '../types/event-context.types';
import { toSettlementContextPayload, toDocumentSentPayload } from '../utils/event-values.utils';

import { toInvoicePayload } from './invoices-event-payloads';
import type { InvoicesEventType } from './invoices-events.types';

@Injectable()
export class InvoicesEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: InvoicesEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishInvoice(
    type:
      | 'invoice.created'
      | 'invoice.issued'
      | 'invoice.voided'
      | 'invoice.paid'
      | 'invoice.unpaid'
      | 'invoice.overdue'
      | 'invoice.credited'
      | 'invoice.written_off'
      | 'invoice.refunded'
      | 'invoice.settlement_recorded',
    invoice: InvoiceEntity,
    context?: SettlementNotificationContext,
  ): void {
    this.events.publish(
      type,
      { ...toInvoicePayload(invoice), ...(context ? toSettlementContextPayload(context) : {}) },
      invoice.userId,
    );
  }

  /** Manual invoice drafts: `invoice.updated` carries the invoice payload, `invoice.deleted` the identifiers. */
  publishInvoiceDraft(type: 'invoice.updated' | 'invoice.deleted', invoice: InvoiceEntity): void {
    const payload =
      type === 'invoice.updated'
        ? toInvoicePayload(invoice)
        : {
            id: invoice.id,
            subscriptionId: invoice.subscriptionId ?? null,
            projectId: invoice.projectId ?? null,
            offerId: invoice.offerId ?? null,
            userId: invoice.userId,
            status: invoice.status,
          };

    this.events.publish(type, payload, invoice.userId);
  }

  /** Invoice or credit note (of a voided invoice) sent to the customer, by the spooler or marked as sent. */
  publishInvoiceSent(
    invoice: Pick<InvoiceEntity, 'id' | 'userId' | 'invoiceNumber'>,
    documentKind: 'invoice' | 'credit_note',
    context: DocumentSentContext,
  ): void {
    this.events.publish(
      'invoice.sent',
      {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber ?? null,
        userId: invoice.userId,
        documentKind,
        ...toDocumentSentPayload(context),
      },
      invoice.userId,
    );
  }
}
