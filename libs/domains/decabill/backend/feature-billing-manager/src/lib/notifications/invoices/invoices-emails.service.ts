import { CUSTOMER_EMAILS, type CustomerEmail, type CustomerEmailsApi } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { customerReferenceContext } from '../utils/email-context.utils';

import { INVOICES_EMAIL_ROUTING } from './invoices-emails.constants';

/** All answers are `false` when no email was queued. */
@Injectable()
export class InvoicesEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** The issued invoice with its PDF and the effort report. */
  async publishInvoiceIssued(invoice: InvoiceEntity, pdfStorageKey: string): Promise<boolean> {
    const { invoiceNumber, effortReportStorageKey } = invoice;

    if (!invoiceNumber) return false;

    return await this.emails.send({
      ...this.addressed('invoice.issued', invoice),
      templateKey: 'invoice-issued',
      context: ({ amount, date }) => {
        const dueDateLabel = date(invoice.dueDate);

        return {
          invoiceNumber,
          amountLabel: amount(Number(invoice.totalGross), invoice.currency),
          ...(dueDateLabel ? { dueDateLabel } : {}),
          ...customerReferenceContext(invoice),
        };
      },
      attachments: [
        { storageKey: pdfStorageKey, filename: `${invoiceNumber}.pdf` },
        ...(effortReportStorageKey
          ? [{ storageKey: effortReportStorageKey, filename: `effort-report-${invoiceNumber}.pdf` }]
          : []),
      ],
    });
  }

  /** The credit note of a voided invoice, in the language of the invoice. */
  async publishVoidDocument(invoice: InvoiceEntity, pdfStorageKey: string, creditNoteNumber: string): Promise<boolean> {
    const { invoiceNumber } = invoice;

    if (!invoiceNumber) return false;

    return await this.emails.send({
      ...this.addressed('invoice.voided', invoice),
      templateKey: 'invoice-voided',
      context: () => ({ invoiceNumber, creditNoteNumber }),
      attachments: [{ storageKey: pdfStorageKey, filename: `${creditNoteNumber}.pdf` }],
    });
  }

  async publishPartialCreditDocument(
    invoice: InvoiceEntity,
    pdfStorageKey: string,
    creditNoteNumber: string,
    creditGross: number,
  ): Promise<void> {
    const { invoiceNumber } = invoice;

    if (!invoiceNumber) return;

    await this.emails.send({
      ...this.addressed('invoice.partial_credit_issued', invoice),
      templateKey: 'invoice-partial-credit',
      context: ({ amount }) => ({
        invoiceNumber,
        creditNoteNumber,
        creditAmountLabel: amount(creditGross, invoice.currency),
      }),
      attachments: [{ storageKey: pdfStorageKey, filename: `${creditNoteNumber}.pdf` }],
    });
  }

  private addressed(
    eventType: keyof typeof INVOICES_EMAIL_ROUTING,
    invoice: InvoiceEntity,
  ): Pick<CustomerEmail, 'eventType' | 'userId' | 'routing' | 'document' | 'record'> {
    return {
      eventType,
      userId: invoice.userId,
      routing: INVOICES_EMAIL_ROUTING[eventType],
      document: invoice,
      record: invoice,
    };
  }
}
