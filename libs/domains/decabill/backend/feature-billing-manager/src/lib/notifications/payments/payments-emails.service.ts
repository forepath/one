import { CUSTOMER_EMAILS, type CustomerEmailsApi, type RecipientProfile } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';

import { PAYMENTS_EMAIL_ROUTING } from './payments-emails.constants';

@Injectable()
export class PaymentsEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  async publishPaymentSucceeded(invoice: InvoiceEntity, context: Record<string, unknown> = {}): Promise<void> {
    await this.send('payment.succeeded', 'payment-succeeded', invoice, context);
  }

  async publishPaymentFailed(invoice: InvoiceEntity, context: Record<string, unknown> = {}): Promise<void> {
    await this.send('payment.failed', 'payment-failed', invoice, context);
  }

  /** Address for the receipts of the payment provider. */
  async resolveCheckoutEmail(
    profile: Pick<RecipientProfile, 'email' | 'notificationRouting'> | null,
  ): Promise<string | undefined> {
    return this.emails.findCheckoutEmail(profile) ?? undefined;
  }

  private async send(
    eventType: keyof typeof PAYMENTS_EMAIL_ROUTING,
    templateKey: string,
    invoice: InvoiceEntity,
    context: Record<string, unknown>,
  ): Promise<void> {
    const { invoiceNumber } = invoice;

    if (!invoiceNumber) return;

    await this.emails.send({
      eventType,
      userId: invoice.userId,
      routing: PAYMENTS_EMAIL_ROUTING[eventType],
      document: invoice,
      record: invoice,
      templateKey,
      context: ({ amount }) => ({
        invoiceNumber,
        amountLabel: amount(Number(invoice.totalGross), invoice.currency),
        ...context,
      }),
    });
  }
}
