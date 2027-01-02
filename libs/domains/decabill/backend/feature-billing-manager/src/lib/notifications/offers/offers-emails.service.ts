import {
  CUSTOMER_EMAILS,
  type CustomerEmailsApi,
  type EmailAttachment,
  type EmailFormat,
} from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { OfferEntity } from '../../offers/entities/offer.entity';
import { customerReferenceContext } from '../utils/email-context.utils';

import { OFFERS_EMAIL_ROUTING } from './offers-emails.constants';

const expiryContext = (offer: OfferEntity, date: EmailFormat['date']): { expiresAtLabel?: string } => {
  const expiresAtLabel = date(offer.expiresAt);

  return expiresAtLabel ? { expiresAtLabel } : {};
};

/** All answers are `false` when no email was queued. */
@Injectable()
export class OffersEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  async publishOfferArchived(offer: OfferEntity, pdfStorageKey: string): Promise<boolean> {
    return await this.send(offer, 'offer.archived', 'offer-archived', ({ date }) => expiryContext(offer, date), {
      storageKey: pdfStorageKey,
      filename: `${offer.offerNumber}.pdf`,
    });
  }

  /** Has the order confirmation attached when it is stored. */
  async publishOfferAcceptedConfirmation(
    offer: OfferEntity,
    confirmationPdfStorageKey?: string | null,
  ): Promise<boolean> {
    const { confirmationNumber } = offer;
    const isAttached = !!confirmationPdfStorageKey && !!confirmationNumber;

    return await this.send(
      offer,
      'offer.accepted',
      'offer-accepted-confirmation',
      () => ({ ...customerReferenceContext(offer), ...(isAttached ? { confirmationNumber } : {}) }),
      isAttached ? { storageKey: confirmationPdfStorageKey, filename: `${confirmationNumber}.pdf` } : undefined,
    );
  }

  /** Somebody in the office recorded that the customer declined. */
  async publishOfferDeclinedConfirmation(offer: OfferEntity): Promise<boolean> {
    return await this.send(offer, 'offer.declined', 'offer-declined-confirmation', () =>
      customerReferenceContext(offer),
    );
  }

  /** A sent offer can no longer be accepted. */
  async publishOfferRevoked(offer: OfferEntity): Promise<boolean> {
    return await this.send(offer, 'offer.revoked', 'offer-revoked', ({ date }) => expiryContext(offer, date));
  }

  async publishOfferExpired(offer: OfferEntity): Promise<boolean> {
    return await this.send(offer, 'offer.expired', 'offer-expired', ({ date }) => expiryContext(offer, date));
  }

  private async send(
    offer: OfferEntity,
    eventType: keyof typeof OFFERS_EMAIL_ROUTING,
    templateKey: string,
    context: (format: EmailFormat) => Record<string, unknown>,
    attachment?: EmailAttachment,
  ): Promise<boolean> {
    const { offerNumber, userId } = offer;

    if (!offerNumber) return false;

    return await this.emails.send({
      eventType,
      userId,
      routing: OFFERS_EMAIL_ROUTING[eventType],
      record: offer,
      templateKey,
      context: (format) => ({
        offerNumber,
        amountLabel: format.amount(Number(offer.totalGross), offer.currency),
        ...context(format),
      }),
      ...(attachment ? { attachments: [attachment] } : {}),
    });
  }
}
