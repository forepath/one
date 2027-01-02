import { CUSTOMER_EMAILS, type CustomerEmailsApi } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { DunningNoticeEntity } from '../../dunning/entities/dunning-notice.entity';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { customerReferenceContext } from '../utils/email-context.utils';

import { DUNNING_EMAIL_ROUTING } from './dunning-emails.constants';

/** All answers are `false` when no email was queued. */
@Injectable()
export class DunningEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  async publishDunningNotice(
    notice: DunningNoticeEntity,
    invoice: InvoiceEntity,
    pdfStorageKey: string,
  ): Promise<boolean> {
    return await this.emails.send({
      eventType: 'dunning_notice.issued',
      userId: notice.userId,
      routing: DUNNING_EMAIL_ROUTING['dunning_notice.issued'],
      document: invoice,
      record: notice,
      templateKey: 'dunning-notice',
      context: ({ amount, date }) => ({
        levelName: notice.levelName,
        noticeNumber: notice.number,
        invoiceNumber: invoice.invoiceNumber ?? '',
        amountLabel: amount(Number(notice.totalDue), notice.currency),
        deadlineLabel: date(notice.deadline) ?? notice.deadline,
        chargesLabel: Number(notice.chargesOpen) > 0 ? amount(Number(notice.chargesOpen), notice.currency) : '',
        ...customerReferenceContext(invoice),
      }),
      attachments: [{ storageKey: pdfStorageKey, filename: `${notice.number}.pdf` }],
      correlationId: notice.id,
    });
  }

  /** The case file goes to the agency. It is no customer, so the email is in the language of the tenant. */
  async publishCollectionCaseFile(params: {
    to: string;
    agencyName: string | null;
    caseNumber: string;
    invoiceNumber: string | null;
    claimTotal: number;
    currency: string;
    pdfStorageKey: string;
    jsonStorageKey: string;
    correlationId: string;
  }): Promise<boolean> {
    await this.emails.sendTo({
      eventType: 'collection_case.submitted',
      to: params.to,
      templateKey: 'collection-case-file',
      context: ({ amount }) => ({
        recipientName: params.agencyName ?? '',
        caseNumber: params.caseNumber,
        invoiceNumber: params.invoiceNumber ?? '',
        amountLabel: amount(params.claimTotal, params.currency),
      }),
      attachments: [
        { storageKey: params.pdfStorageKey, filename: `${params.caseNumber}.pdf` },
        { storageKey: params.jsonStorageKey, filename: `${params.caseNumber}.json` },
      ],
      correlationId: params.correlationId.slice(0, 64),
    });

    return true;
  }
}
