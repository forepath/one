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
import { ProjectEffortReportService } from '../../projects/services/project-effort-report.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { InvoicePdfService } from '../../services/invoice-pdf.service';
import { InvoiceService } from '../../services/invoice.service';
import { describeDocumentSent, publishDocumentSent, toLetterCover } from '../../utils/document-delivery.utils';

const toRecipient = ({ id, userId, invoiceNumber }: InvoiceEntity): DocumentRecipient => ({
  userId,
  number: invoiceNumber ?? id,
});

/** Sends invoices with their effort report. */
@Injectable()
export class InvoiceDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly documents: InvoiceService,
    private readonly pdfs: InvoicePdfService,
    private readonly effortReports: ProjectEffortReportService,
    private readonly emails: InvoicesEmailsService,
    private readonly events: InvoicesEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async getSendable(id: string): Promise<DocumentRecipient> {
    const invoice = await this.invoices.findByIdOrThrow(id);

    this.documents.assertInvoiceSendable(invoice);

    return toRecipient(invoice);
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.invoices.claimDelivery(id, 'sentAt', at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.invoices.releaseDelivery(id, 'sentAt', at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const invoice = await this.invoices.findByIdOrThrow(id);

    assertDeliveryClaim(invoice.sentAt, claimedAt);

    // Voided while the job was waiting. The customer gets the credit note instead.
    if (invoice.status === InvoiceStatus.VOID) {
      throw permanentSpoolError('The invoice was voided and is no longer sent');
    }

    return {
      ...toRecipient(invoice),
      sendEmail: async () => await this.sendEmail(invoice),
      readLetter: async () => await this.readLetter(invoice),
      recordSent: async (sent) => await this.recordSent(invoice, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    return toLetterCover(await this.invoices.findById(id));
  }

  private async sendEmail(invoice: InvoiceEntity): Promise<boolean> {
    const storageKey = await this.documents.getStoredPdfKey(invoice);

    // Creating the PDF may have changed the invoice
    return await this.emails.publishInvoiceIssued(await this.invoices.findByIdOrThrow(invoice.id), storageKey);
  }

  private async readLetter(invoice: InvoiceEntity): Promise<LetterContent<Buffer>> {
    const storageKey = await this.documents.getStoredPdfKey(invoice);
    const fresh = await this.invoices.findByIdOrThrow(invoice.id);
    const pdfs = [await this.pdfs.readPdf(storageKey)];

    if (fresh.effortReportStorageKey) pdfs.push(await this.effortReports.getPdfBufferForInvoice(fresh));

    return {
      documentNumber: invoice.invoiceNumber ?? invoice.id,
      documentDate: invoice.issuedAt ?? null,
      pdfs,
    };
  }

  private async recordSent(invoice: InvoiceEntity, sent: DocumentSent): Promise<void> {
    const { id, userId, invoiceNumber } = invoice;

    publishDocumentSent(sent, (context) => this.events.publishInvoiceSent(invoice, 'invoice', context));
    await this.auditLog.log({
      ...describeDocumentSent(sent, 'invoice.send', `invoice ${invoiceNumber ?? id}`),
      invoiceId: id,
      userId,
      context: { adminUserId: sent.adminUserId, invoiceNumber },
    });
  }
}
