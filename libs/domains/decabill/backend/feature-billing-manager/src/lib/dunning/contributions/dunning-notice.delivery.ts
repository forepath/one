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
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { DunningEmailsService } from '../../notifications/dunning/dunning-emails.service';
import { DunningEventsService } from '../../notifications/dunning/dunning-events.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { describeDocumentSent, publishDocumentSent, toLetterCover } from '../../utils/document-delivery.utils';
import type { DunningNoticeEntity } from '../entities/dunning-notice.entity';
import { DunningCasesRepository, DunningNoticesRepository } from '../repositories/dunning.repositories';
import { DunningDocumentsService } from '../services/dunning-documents.service';

const SETTLED = 'The invoice has been settled; the notice is no longer sent';
const isSettled = ({ status, balanceDue }: InvoiceEntity): boolean =>
  !OPEN_OVERDUE_INVOICE_STATUSES.includes(status) || Number(balanceDue) <= 0.005;

/** Sends dunning notices while their invoice is open. */
@Injectable()
export class DunningNoticeDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    private readonly notices: DunningNoticesRepository,
    private readonly cases: DunningCasesRepository,
    private readonly invoices: InvoicesRepository,
    private readonly documents: DunningDocumentsService,
    private readonly emails: DunningEmailsService,
    private readonly events: DunningEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async getSendable(id: string, isRetry = false): Promise<DocumentRecipient> {
    const notice = await this.notices.findById(id);

    if (!notice) {
      throw isRetry
        ? new BadRequestException('The dunning notice no longer exists')
        : new NotFoundException('Dunning notice not found');
    }

    if (notice.sentAt) throw new BadRequestException('Dunning notice has already been sent');

    if (isSettled(await this.invoices.findByIdOrThrow(notice.invoiceId))) throw new BadRequestException(SETTLED);

    return { userId: notice.userId, number: notice.number };
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.notices.claimDelivery(id, at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.notices.releaseDelivery(id, at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const notice = await this.notices.findById(id);

    if (!notice) throw permanentSpoolError('The dunning notice no longer exists');

    assertDeliveryClaim(notice.sentAt, claimedAt);

    const invoice = await this.invoices.findByIdOrThrow(notice.invoiceId);

    // Paid while the job was waiting
    if (isSettled(invoice)) throw permanentSpoolError(SETTLED);

    return {
      userId: notice.userId,
      number: notice.number,
      sendEmail: async () =>
        await this.emails.publishDunningNotice(notice, invoice, await this.getPdfKey(notice, invoice)),
      readLetter: async () => await this.readLetter(notice, invoice),
      recordSent: async (sent) => await this.recordSent(notice, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    const notice = await this.notices.findById(id);
    const invoice = notice?.invoiceId ? await this.invoices.findById(notice.invoiceId) : null;

    return toLetterCover(invoice, notice?.language);
  }

  /** Creates the PDF when that has failed before. */
  private async getPdfKey(notice: DunningNoticeEntity, invoice: InvoiceEntity): Promise<string> {
    if (notice.pdfStorageKey) return notice.pdfStorageKey;

    const dunningCase = await this.cases.findById(notice.caseId);

    if (!dunningCase) throw permanentSpoolError('The dunning case of the notice no longer exists');

    return await this.documents.ensureNoticePdf(notice, { invoice, dunningCase });
  }

  private async readLetter(notice: DunningNoticeEntity, invoice: InvoiceEntity): Promise<LetterContent<Buffer>> {
    return {
      documentNumber: notice.number,
      documentDate: new Date(`${notice.noticeDate}T00:00:00Z`),
      pdfs: [await this.documents.readNoticePdf(await this.getPdfKey(notice, invoice))],
    };
  }

  private async recordSent(notice: DunningNoticeEntity, sent: DocumentSent): Promise<void> {
    const { id, number, levelName, invoiceId, userId } = notice;

    publishDocumentSent(sent, (context) => this.events.publishDunningNoticeSent(notice, context));
    await this.auditLog.log({
      ...describeDocumentSent(sent, 'invoice.dunning_notice_send', `${levelName} ${number}`),
      invoiceId,
      userId,
      context: { adminUserId: sent.adminUserId, noticeId: id, noticeNumber: number },
    });
  }
}
