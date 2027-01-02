import {
  assertDeliveryClaim,
  type DeliverableDocumentSource,
  type DocumentDeliveryChannel,
  type DocumentRecipient,
  type DocumentSent,
  type LetterContent,
  type LetterCover,
  type OpenedDocument,
  permanentSpoolError,
} from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { Inject, Injectable } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { InvoicesEmailsService } from '../../notifications/invoices/invoices-emails.service';
import { InvoicesEventsService } from '../../notifications/invoices/invoices-events.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { buildCreditNoteNumber } from '../../services/e-invoice-document-options';
import { InvoicePdfService } from '../../services/invoice-pdf.service';
import { InvoiceService } from '../../services/invoice.service';
import { describeDocumentSent, publishDocumentSent, toLetterCover } from '../../utils/document-delivery.utils';

const toRecipient = ({ userId, invoiceNumber }: InvoiceEntity): DocumentRecipient => ({
  userId,
  number: buildCreditNoteNumber(invoiceNumber as string),
});

/** Sends the credit notes of voided invoices. */
@Injectable()
export class CreditNoteDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly documents: InvoiceService,
    private readonly pdfs: InvoicePdfService,
    private readonly emails: InvoicesEmailsService,
    private readonly events: InvoicesEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async getSendable(id: string): Promise<DocumentRecipient> {
    const invoice = await this.invoices.findByIdOrThrow(id);

    this.documents.assertCreditNoteSendable(invoice);

    return toRecipient(invoice);
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.invoices.claimDelivery(id, 'voidDocumentSentAt', at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.invoices.releaseDelivery(id, 'voidDocumentSentAt', at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const invoice = await this.invoices.findByIdOrThrow(id);

    assertDeliveryClaim(invoice.voidDocumentSentAt, claimedAt);

    if (invoice.status !== InvoiceStatus.VOID) {
      throw permanentSpoolError('Only voided invoices have a credit note to send');
    }

    const recipient = toRecipient(invoice);

    return {
      ...recipient,
      sendEmail: async () => {
        const storageKey = await this.documents.getStoredVoidDocumentKey(invoice);

        return await this.emails.publishVoidDocument(invoice, storageKey, recipient.number);
      },
      readLetter: async () => await this.readLetter(invoice, recipient.number),
      recordSent: async (sent) => await this.recordSent(invoice, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    return toLetterCover(await this.invoices.findById(id));
  }

  private async readLetter(invoice: InvoiceEntity, documentNumber: string): Promise<LetterContent<Buffer>> {
    const pdf = await this.pdfs.readPdf(await this.documents.getStoredVoidDocumentKey(invoice));

    return { documentNumber, documentDate: invoice.voidedAt ?? null, pdfs: [pdf] };
  }

  private async recordSent(invoice: InvoiceEntity, sent: DocumentSent): Promise<void> {
    const { id, userId, invoiceNumber } = invoice;
    const document = `credit note for invoice ${invoiceNumber ?? id}`;

    publishDocumentSent(sent, (context) => this.events.publishInvoiceSent(invoice, 'credit_note', context));
    await this.auditLog.log({
      ...describeDocumentSent(sent, 'invoice.void_document_send', document),
      invoiceId: id,
      userId,
      context: { adminUserId: sent.adminUserId, invoiceNumber },
    });
  }
}
