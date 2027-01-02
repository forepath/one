import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Inject, BadRequestException, Injectable, Optional } from '@nestjs/common';

import { DeliverableDocumentType, DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { InvoiceStatus, OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import { DocumentEventType, DocumentStatus } from '../../documents/constants/document.constants';
import type { DocumentEntity } from '../../documents/entities/document.entity';
import { DocumentEventsRepository } from '../../documents/repositories/document-events.repository';
import { DocumentDeliveryClaimsService } from '../../documents/services/document-delivery-claims.service';
import { DocumentNotificationsService } from '../../documents/services/document-notifications.service';
import type { DunningNoticeEntity } from '../../dunning/entities/dunning-notice.entity';
import { DunningCasesRepository, DunningNoticesRepository } from '../../dunning/repositories/dunning.repositories';
import { DunningDocumentsService } from '../../dunning/services/dunning-documents.service';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { DocumentsEventsService } from '../../notifications/documents/documents-events.service';
import { DunningEmailsService } from '../../notifications/dunning/dunning-emails.service';
import { DunningEventsService } from '../../notifications/dunning/dunning-events.service';
import { InvoicesEmailsService } from '../../notifications/invoices/invoices-emails.service';
import { InvoicesEventsService } from '../../notifications/invoices/invoices-events.service';
import { OffersEmailsService } from '../../notifications/offers/offers-emails.service';
import { OffersEventsService } from '../../notifications/offers/offers-events.service';
import type { DocumentSentContext } from '../../notifications/types/event-context.types';
import { OfferStatus } from '../../offers/constants/offer-status.constants';
import type { OfferEntity } from '../../offers/entities/offer.entity';
import { OffersRepository } from '../../offers/repositories/offers.repository';
import { OfferArchiveService } from '../../offers/services/offer-archive.service';
import { OfferConfirmationService } from '../../offers/services/offer-confirmation.service';
import { buildOrderConfirmationNumber } from '../../offers/services/offer-pdf-presentation.util';
import { OfferPdfService } from '../../offers/services/offer-pdf.service';
import { PostalLetterService } from '../../postal-providers/postal-letter.service';
import { ProjectEffortReportService } from '../../projects/services/project-effort-report.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { PostalLettersRepository } from '../../repositories/postal-letters.repository';
import { buildCreditNoteNumber } from '../../services/e-invoice-document-options';
import { InvoicePdfService } from '../../services/invoice-pdf.service';
import { InvoiceService } from '../../services/invoice.service';
import { DocumentDeliveryService, type DocumentSendPayload } from '../document-delivery.service';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import { PreferredLetterService } from '../preferred-letter.service';
import { SpoolPermanentError, type SpoolKindHandler, type SpoolRunResult } from '../spool-kind-handler.interface';
import { SpoolJobKind } from '../spooler.constants';

type DeliverableDocument =
  | { type: DeliverableDocumentType.INVOICE | DeliverableDocumentType.CREDIT_NOTE; invoice: InvoiceEntity }
  | { type: DeliverableDocumentType.OFFER; offer: OfferEntity }
  | { type: DeliverableDocumentType.ORDER_CONFIRMATION; offer: OfferEntity }
  | { type: DeliverableDocumentType.DUNNING_NOTICE; notice: DunningNoticeEntity; invoice: InvoiceEntity }
  | { type: DeliverableDocumentType.SIGNED_DOCUMENT; document: DocumentEntity };

function documentUserId(document: DeliverableDocument): string {
  if (document.type === DeliverableDocumentType.OFFER || document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
    return document.offer.userId;
  }

  if (document.type === DeliverableDocumentType.DUNNING_NOTICE) return document.notice.userId;

  if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) return document.document.customerUserId as string;

  return document.invoice.userId;
}

/**
 * Worker side of document sends (`document.send`): emails the document (PDF attached, as before) or submits it as a
 * letter to the postal provider. Runs only while the document is still claimed by this job; a final failure or a
 * cancellation releases the claim.
 */
@Injectable()
export class DocumentSendSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.DOCUMENT_SEND;

  constructor(
    private readonly invoicesRepository: InvoicesRepository,
    private readonly offersRepository: OffersRepository,
    private readonly invoiceService: InvoiceService,
    private readonly invoicePdfService: InvoicePdfService,
    private readonly projectEffortReportService: ProjectEffortReportService,
    private readonly offerArchiveService: OfferArchiveService,
    private readonly offerPdfService: OfferPdfService,
    private readonly offerEmails: OffersEmailsService,
    private readonly dunningEmails: DunningEmailsService,
    private readonly invoiceEmails: InvoicesEmailsService,
    private readonly postalLetterService: PostalLetterService,
    private readonly postalLettersRepository: PostalLettersRepository,
    private readonly documentDelivery: DocumentDeliveryService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly dunningNotices: DunningNoticesRepository,
    private readonly dunningCases: DunningCasesRepository,
    private readonly dunningDocuments: DunningDocumentsService,
    private readonly offerConfirmationService: OfferConfirmationService,
    @Optional() private readonly preferredLetter?: PreferredLetterService,
    @Optional() private readonly documentWebhooks?: DocumentsEventsService,
    @Optional() private readonly offerEvents?: OffersEventsService,
    @Optional() private readonly dunningEvents?: DunningEventsService,
    @Optional() private readonly invoiceEvents?: InvoicesEventsService,
    @Optional() private readonly signedDocuments?: DocumentDeliveryClaimsService,
    @Optional() private readonly documentNotifications?: DocumentNotificationsService,
    @Optional() private readonly documentEvents?: DocumentEventsRepository,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const payload = readPayload(job);
    const claimedAt = new Date(payload.claimedAt);
    const document = await this.loadClaimedDocument(
      payload.documentType,
      job.documentId as string,
      payload.supplementary ? null : claimedAt,
    );

    if (payload.channel === DocumentDeliveryChannel.LETTER) {
      return await this.sendLetter(job, payload, document, claimedAt);
    }

    await this.sendEmail(document);
    await this.logSent(job, document, payload, 'email');
    await this.preferredLetter?.sendIfPreferred({
      documentType: payload.documentType,
      documentId: job.documentId as string,
      documentNumber: documentNumberOf(document),
      userId: documentUserId(document),
      adminUserId: payload.adminUserId,
    });

    return {};
  }

  async onAbandoned(job: SpoolJobEntity): Promise<void> {
    const payload = readPayload(job);

    if (payload.supplementary) {
      // The email owns the document's sent state.
      return;
    }

    await this.documentDelivery.release(payload.documentType, job.documentId as string, new Date(payload.claimedAt));
  }

  /** A failed send is retried only while the document is still unsent; it is claimed again for the new attempt. */
  async prepareRetry(job: SpoolJobEntity): Promise<Record<string, unknown>> {
    const payload = readPayload(job);
    const documentId = job.documentId as string;

    if (payload.supplementary) {
      // Same delivery again (same idempotency key): only the document state and the postal setup are checked.
      const document = await this.loadClaimedDocument(payload.documentType, documentId, null);
      const userId = documentUserId(document);

      await this.documentDelivery.assertChannelReady(payload.channel, userId);

      return { ...payload };
    }

    const userId = await this.loadUnsentDocumentUserId(payload.documentType, documentId);

    await this.documentDelivery.assertChannelReady(payload.channel, userId);

    const at = new Date();

    if (!(await this.documentDelivery.claim(payload.documentType, documentId, at, payload.channel))) {
      throw new BadRequestException('The document has been sent meanwhile');
    }

    const { externalLetterId: _previous, ...rest } = payload;

    return { ...rest, claimedAt: at.toISOString() };
  }

  private async sendEmail(document: DeliverableDocument): Promise<void> {
    let queued: boolean;

    if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) {
      queued = (await this.documentNotifications?.deliverToCustomer(document.document)) ?? false;
    } else if (document.type === DeliverableDocumentType.OFFER) {
      const storageKey = await this.offerArchiveService.getStoredPdfKey(document.offer);

      queued = await this.offerEmails.publishOfferArchived(document.offer, storageKey);
    } else if (document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
      const storageKey = await this.offerConfirmationService.getStoredPdfKey(document.offer);
      const fresh = await this.offersRepository.findByIdOrThrow(document.offer.id);

      queued = await this.offerEmails.publishOfferAcceptedConfirmation(fresh, storageKey);
    } else if (document.type === DeliverableDocumentType.DUNNING_NOTICE) {
      const storageKey = await this.noticePdfKey(document.notice, document.invoice);

      queued = await this.dunningEmails.publishDunningNotice(document.notice, document.invoice, storageKey);
    } else if (document.type === DeliverableDocumentType.INVOICE) {
      const storageKey = await this.invoiceService.getStoredPdfKey(document.invoice);
      const fresh = await this.invoicesRepository.findByIdOrThrow(document.invoice.id);

      queued = await this.invoiceEmails.publishInvoiceIssued(fresh, storageKey);
    } else {
      const invoice = document.invoice;
      const storageKey = await this.invoiceService.getStoredVoidDocumentKey(invoice);

      queued = await this.invoiceEmails.publishVoidDocument(
        invoice,
        storageKey,
        buildCreditNoteNumber(invoice.invoiceNumber as string),
      );
    }

    if (!queued) {
      throw new SpoolPermanentError('Customer has no billing email address; nothing was sent');
    }
  }

  private async sendLetter(
    job: SpoolJobEntity,
    payload: DocumentSendPayload,
    document: DeliverableDocument,
    claimedAt: Date,
  ): Promise<SpoolRunResult> {
    const documentId = job.documentId as string;
    const existing = await this.postalLettersRepository.findByDocumentClaim(
      payload.documentType,
      documentId,
      claimedAt,
    );

    if (existing) {
      // An earlier attempt submitted the letter but did not finish the job.
      return { payload: { externalLetterId: existing.externalId } };
    }

    const { userId, documentNumber, documentDate, pdfs } = await this.letterContent(document);
    const letter = await this.postalLetterService.dispatch({
      documentType: payload.documentType,
      documentId,
      documentNumber,
      documentDate,
      userId,
      pdfs,
      claimedAt,
      adminUserId: payload.adminUserId,
      supplementary: payload.supplementary === true,
    });

    await this.logSent(job, document, payload, 'letter');

    return { payload: { externalLetterId: letter.externalId } };
  }

  /** Stored notice PDF; generated when it is still missing (failed generation at issue time). */
  private async noticePdfKey(notice: DunningNoticeEntity, invoice: InvoiceEntity): Promise<string> {
    if (notice.pdfStorageKey) {
      return notice.pdfStorageKey;
    }

    const dunningCase = await this.dunningCases.findById(notice.caseId);

    if (!dunningCase) {
      throw new SpoolPermanentError('The dunning case of the notice no longer exists');
    }

    return await this.dunningDocuments.ensureNoticePdf(notice, { invoice, dunningCase });
  }

  private async letterContent(document: DeliverableDocument): Promise<{
    userId: string;
    documentNumber: string;
    documentDate: Date | null;
    pdfs: Buffer[];
  }> {
    if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) {
      const signed = document.document;

      if (!this.fileStorage || !signed.finalStorageKey) {
        throw new SpoolPermanentError('The signed document has no final PDF');
      }

      return {
        userId: signed.customerUserId as string,
        documentNumber: signed.number,
        documentDate: signed.completedAt ?? null,
        pdfs: [await this.fileStorage.readFile(FileStorageScope.documentsSigned, signed.finalStorageKey)],
      };
    }

    if (document.type === DeliverableDocumentType.OFFER) {
      const offer = document.offer;
      const pdf = await this.offerPdfService.readPdf(await this.offerArchiveService.getStoredPdfKey(offer));

      return {
        userId: offer.userId,
        documentNumber: offer.offerNumber ?? offer.id,
        documentDate: offer.archivedAt ?? null,
        pdfs: [pdf],
      };
    }

    if (document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
      const offer = document.offer;
      const storageKey = await this.offerConfirmationService.getStoredPdfKey(offer);
      const fresh = await this.offersRepository.findByIdOrThrow(offer.id);

      return {
        userId: offer.userId,
        documentNumber: fresh.confirmationNumber ?? buildOrderConfirmationNumber(offer),
        documentDate: offer.acceptedAt ?? null,
        pdfs: [await this.offerPdfService.readPdf(storageKey)],
      };
    }

    if (document.type === DeliverableDocumentType.DUNNING_NOTICE) {
      const notice = document.notice;
      const pdf = await this.dunningDocuments.readNoticePdf(await this.noticePdfKey(notice, document.invoice));

      return {
        userId: notice.userId,
        documentNumber: notice.number,
        documentDate: new Date(`${notice.noticeDate}T00:00:00Z`),
        pdfs: [pdf],
      };
    }

    const invoice = document.invoice;

    if (document.type === DeliverableDocumentType.CREDIT_NOTE) {
      const pdf = await this.invoicePdfService.readPdf(await this.invoiceService.getStoredVoidDocumentKey(invoice));

      return {
        userId: invoice.userId,
        documentNumber: buildCreditNoteNumber(invoice.invoiceNumber as string),
        documentDate: invoice.voidedAt ?? null,
        pdfs: [pdf],
      };
    }

    const storageKey = await this.invoiceService.getStoredPdfKey(invoice);
    const fresh = await this.invoicesRepository.findByIdOrThrow(invoice.id);
    const pdfs = [await this.invoicePdfService.readPdf(storageKey)];

    if (fresh.effortReportStorageKey) {
      pdfs.push(await this.projectEffortReportService.getPdfBufferForInvoice(fresh));
    }

    return {
      userId: invoice.userId,
      documentNumber: invoice.invoiceNumber ?? invoice.id,
      documentDate: invoice.issuedAt ?? null,
      pdfs,
    };
  }

  /**
   * The document, as long as it is still claimed by this job's delivery (not cancelled, voided or re-sent).
   * `claimedAt: null` (supplementary letters) skips the claim check; the status checks always apply.
   */
  private async loadClaimedDocument(
    type: DeliverableDocumentType,
    documentId: string,
    claimedAt: Date | null,
  ): Promise<DeliverableDocument> {
    if (type === DeliverableDocumentType.SIGNED_DOCUMENT) {
      const signed = await this.signedDocuments?.findById(documentId);

      if (!signed) {
        throw new SpoolPermanentError('The document no longer exists');
      }

      if (claimedAt) assertClaim(signed.deliveredAt, claimedAt);

      if (signed.status !== DocumentStatus.COMPLETED || !signed.finalStorageKey || !signed.customerUserId) {
        throw new SpoolPermanentError('Only completed documents of a customer are sent');
      }

      return { type, document: signed };
    }

    if (type === DeliverableDocumentType.OFFER) {
      const offer = await this.offersRepository.findByIdOrThrow(documentId);

      if (claimedAt) assertClaim(offer.sentAt, claimedAt);

      // Revoked / answered while the send waited in the queue: the customer must not get it anymore.
      if (offer.status !== OfferStatus.ARCHIVED) {
        throw new SpoolPermanentError(`The offer is ${offer.status} and is no longer sent`);
      }

      return { type, offer };
    }

    if (type === DeliverableDocumentType.ORDER_CONFIRMATION) {
      const offer = await this.offersRepository.findByIdOrThrow(documentId);

      if (claimedAt) assertClaim(offer.confirmationSentAt, claimedAt);

      if (offer.status !== OfferStatus.ACCEPTED) {
        throw new SpoolPermanentError(`The offer is ${offer.status}; it has no order confirmation`);
      }

      return { type, offer };
    }

    if (type === DeliverableDocumentType.DUNNING_NOTICE) {
      const notice = await this.dunningNotices.findById(documentId);

      if (!notice) {
        throw new SpoolPermanentError('The dunning notice no longer exists');
      }

      if (claimedAt) assertClaim(notice.sentAt, claimedAt);

      const noticeInvoice = await this.invoicesRepository.findByIdOrThrow(notice.invoiceId);

      // Paid while the send waited in the queue: the customer must not get a reminder anymore.
      if (!OPEN_OVERDUE_INVOICE_STATUSES.includes(noticeInvoice.status) || Number(noticeInvoice.balanceDue) <= 0.005) {
        throw new SpoolPermanentError('The invoice has been settled; the notice is no longer sent');
      }

      return { type, notice, invoice: noticeInvoice };
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(documentId);

    if (claimedAt) {
      assertClaim(type === DeliverableDocumentType.INVOICE ? invoice.sentAt : invoice.voidDocumentSentAt, claimedAt);
    }

    // Voided while the invoice send waited in the queue (its credit note is sent instead), or not voided (credit note).
    if (type === DeliverableDocumentType.INVOICE && invoice.status === InvoiceStatus.VOID) {
      throw new SpoolPermanentError('The invoice was voided and is no longer sent');
    }

    if (type === DeliverableDocumentType.CREDIT_NOTE && invoice.status !== InvoiceStatus.VOID) {
      throw new SpoolPermanentError('Only voided invoices have a credit note to send');
    }

    if (type === DeliverableDocumentType.INVOICE) {
      return { type, invoice };
    }

    return { type: DeliverableDocumentType.CREDIT_NOTE, invoice };
  }

  private async loadUnsentDocumentUserId(type: DeliverableDocumentType, documentId: string): Promise<string> {
    if (type === DeliverableDocumentType.SIGNED_DOCUMENT) {
      const signed = await this.signedDocuments?.findById(documentId);

      if (!signed) {
        throw new BadRequestException('The document no longer exists');
      }

      return this.documentDelivery.assertSignedDocumentSendable(signed);
    }

    if (type === DeliverableDocumentType.DUNNING_NOTICE) {
      const notice = await this.dunningNotices.findById(documentId);

      if (!notice) {
        throw new BadRequestException('The dunning notice no longer exists');
      }

      await this.documentDelivery.assertDunningNoticeSendable(notice);

      return notice.userId;
    }

    if (type === DeliverableDocumentType.OFFER) {
      const offer = await this.offersRepository.findByIdOrThrow(documentId);

      this.offerArchiveService.assertOfferSendable(offer);

      return offer.userId;
    }

    if (type === DeliverableDocumentType.ORDER_CONFIRMATION) {
      const offer = await this.offersRepository.findByIdOrThrow(documentId);

      this.offerConfirmationService.assertConfirmationSendable(offer);

      return offer.userId;
    }

    const invoice = await this.invoicesRepository.findByIdOrThrow(documentId);

    if (type === DeliverableDocumentType.INVOICE) {
      this.invoiceService.assertInvoiceSendable(invoice);
    } else {
      this.invoiceService.assertCreditNoteSendable(invoice);
    }

    return invoice.userId;
  }

  /** Audit entries as before the spooler (`invoice.send`, `offer.send` …), now written when the send happened. */
  private async logSent(
    job: SpoolJobEntity,
    document: DeliverableDocument,
    payload: DocumentSendPayload,
    channel: 'email' | 'letter',
  ): Promise<void> {
    const suffix = channel === 'letter' ? '_letter' : '';
    const how = channel === 'letter' ? ' as a letter' : '';
    const context = { adminUserId: payload.adminUserId };

    this.publishSent(document, {
      channel,
      // The document's recorded send date (the claim); supplementary letters do not change it.
      sentAt: payload.supplementary ? new Date() : payload.claimedAt,
      spoolJobId: job.id,
      supplementary: payload.supplementary === true,
    });

    if (document.type === DeliverableDocumentType.OFFER) {
      const offer = document.offer;

      await this.auditLog.log({
        process: `offer.send${suffix}`,
        level: 'info',
        message: `Sent offer ${offer.offerNumber ?? offer.id} to the customer${how}`,
        offerId: offer.id,
        userId: offer.userId,
        context: { ...context, offerNumber: offer.offerNumber },
      });
      await this.offerArchiveService.afterDelivery(offer.id);

      return;
    }

    if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) {
      const signed = document.document;

      await this.documentEvents?.append({
        documentId: signed.id,
        type: DocumentEventType.DELIVERED,
        actorUserId: payload.adminUserId,
        details: { channel, spoolJobId: job.id, supplementary: payload.supplementary === true },
      });
      await this.auditLog.log({
        process: `document.send${suffix}`,
        level: 'info',
        message: `Sent signed document ${signed.number} to the customer${how}`,
        userId: signed.customerUserId ?? undefined,
        correlationId: signed.id,
        context: { ...context, documentId: signed.id, number: signed.number },
      });

      return;
    }

    if (document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
      const offer = document.offer;
      const confirmationNumber = offer.confirmationNumber ?? buildOrderConfirmationNumber(offer);

      await this.auditLog.log({
        process: `offer.confirmation_send${suffix}`,
        level: 'info',
        message: `Sent order confirmation ${confirmationNumber} to the customer${how}`,
        offerId: offer.id,
        userId: offer.userId,
        context: { ...context, offerNumber: offer.offerNumber, confirmationNumber },
      });

      return;
    }

    if (document.type === DeliverableDocumentType.DUNNING_NOTICE) {
      const notice = document.notice;

      await this.auditLog.log({
        process: `invoice.dunning_notice_send${suffix}`,
        level: 'info',
        message: `Sent ${notice.levelName} ${notice.number} to the customer${how}`,
        invoiceId: notice.invoiceId,
        userId: notice.userId,
        context: { ...context, noticeId: notice.id, noticeNumber: notice.number },
      });

      return;
    }

    const invoice = document.invoice;
    const creditNote = document.type === DeliverableDocumentType.CREDIT_NOTE;

    await this.auditLog.log({
      process: creditNote ? `invoice.void_document_send${suffix}` : `invoice.send${suffix}`,
      level: 'info',
      message: creditNote
        ? `Sent credit note for invoice ${invoice.invoiceNumber ?? invoice.id} to the customer${how}`
        : `Sent invoice ${invoice.invoiceNumber ?? invoice.id} to the customer${how}`,
      invoiceId: invoice.id,
      userId: invoice.userId,
      context: { ...context, invoiceNumber: invoice.invoiceNumber },
    });
  }

  /** `invoice.sent` (invoice / credit note), `offer.sent` or `dunning_notice.sent`; best effort. */
  private publishSent(document: DeliverableDocument, context: DocumentSentContext): void {
    try {
      if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) {
        this.documentWebhooks?.publishDocument('document.delivered', document.document, { channel: context.channel });
      } else if (document.type === DeliverableDocumentType.OFFER) {
        this.offerEvents?.publishOfferSent(document.offer, context);
      } else if (document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
        this.offerEvents?.publishOfferConfirmationSent(document.offer, context);
      } else if (document.type === DeliverableDocumentType.DUNNING_NOTICE) {
        this.dunningEvents?.publishDunningNoticeSent(document.notice, context);
      } else {
        this.invoiceEvents?.publishInvoiceSent(
          document.invoice,
          document.type === DeliverableDocumentType.CREDIT_NOTE ? 'credit_note' : 'invoice',
          context,
        );
      }
    } catch {
      // Webhooks are best effort.
    }
  }
}

function readPayload(job: SpoolJobEntity): DocumentSendPayload {
  const payload = job.payload as Partial<DocumentSendPayload>;

  if (
    !job.documentId ||
    !payload.documentType ||
    !Object.values(DeliverableDocumentType).includes(payload.documentType) ||
    (payload.channel !== DocumentDeliveryChannel.EMAIL && payload.channel !== DocumentDeliveryChannel.LETTER) ||
    typeof payload.claimedAt !== 'string'
  ) {
    throw new SpoolPermanentError('Invalid document send job');
  }

  return payload as DocumentSendPayload;
}

function assertClaim(current: Date | null | undefined, claimedAt: Date): void {
  if (!current || new Date(current).getTime() !== claimedAt.getTime()) {
    throw new SpoolPermanentError('The document is no longer waiting for this delivery');
  }
}

function documentNumberOf(document: DeliverableDocument): string {
  if (document.type === DeliverableDocumentType.SIGNED_DOCUMENT) return document.document.number;

  if (document.type === DeliverableDocumentType.OFFER) return document.offer.offerNumber ?? document.offer.id;

  if (document.type === DeliverableDocumentType.ORDER_CONFIRMATION) {
    return document.offer.confirmationNumber ?? buildOrderConfirmationNumber(document.offer);
  }

  if (document.type === DeliverableDocumentType.DUNNING_NOTICE) return document.notice.number;

  return document.type === DeliverableDocumentType.CREDIT_NOTE
    ? buildCreditNoteNumber(document.invoice.invoiceNumber as string)
    : (document.invoice.invoiceNumber ?? document.invoice.id);
}
