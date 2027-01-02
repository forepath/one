import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import type { OfferLineItemEntity } from '../../offers/entities/offer-line-item.entity';
import type { OfferEntity } from '../../offers/entities/offer.entity';
import type { DocumentSentContext } from '../types/event-context.types';
import { toDocumentSentPayload } from '../utils/event-values.utils';

import { toOfferPayload } from './offers-event-payloads';

@Injectable()
export class OffersEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publishOffer(
    type:
      | 'offer.created'
      | 'offer.updated'
      | 'offer.archived'
      | 'offer.revoked'
      | 'offer.accepted'
      | 'offer.declined'
      | 'offer.expired',
    offer: OfferEntity,
  ): void {
    this.events.publish(type, toOfferPayload(offer), offer.userId);
  }

  publishOfferLineFulfilled(
    offer: OfferEntity,
    line: OfferLineItemEntity,
    context: Record<string, unknown> = {},
  ): void {
    this.events.publish(
      'offer.line.fulfilled',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        lineId: line.id,
        lineType: line.lineType,
        ...context,
      },
      offer.userId,
    );
  }

  /** Draft invoice held for an accepted offer (`delayed` / `manual` invoicing): not numbered, booked or sent yet. */
  publishOfferInvoiceHeld(
    offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>,
    invoice: Pick<InvoiceEntity, 'id' | 'totalGross' | 'currency' | 'scheduledIssueAt'>,
  ): void {
    this.events.publish(
      'offer.invoice.held',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        invoiceId: invoice.id,
        totalGross: Number(invoice.totalGross),
        currency: invoice.currency,
        scheduledIssueAt: invoice.scheduledIssueAt?.toISOString() ?? null,
      },
      offer.userId,
    );
  }

  /** A held draft of an accepted offer was issued (`schedule`: release date reached, `admin`: issued by an admin). */
  publishOfferInvoiceReleased(
    offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>,
    invoice: Pick<InvoiceEntity, 'id' | 'invoiceNumber' | 'totalGross' | 'currency' | 'issuedAt'>,
    releasedBy: 'schedule' | 'admin',
  ): void {
    this.events.publish(
      'offer.invoice.released',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber ?? null,
        totalGross: Number(invoice.totalGross),
        currency: invoice.currency,
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        releasedBy,
      },
      offer.userId,
    );
  }

  publishOfferLineFulfillmentFailed(offer: OfferEntity, line: OfferLineItemEntity, message: string): void {
    this.events.publish(
      'offer.line.fulfillment_failed',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        lineId: line.id,
        lineType: line.lineType,
        message,
      },
      offer.userId,
    );
  }

  /** Draft offer deleted: identifiers only. */
  publishOfferDeleted(offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>): void {
    this.events.publish('offer.deleted', { offerId: offer.id, offerNumber: offer.offerNumber ?? null }, offer.userId);
  }

  publishOfferSent(offer: Pick<OfferEntity, 'id' | 'userId' | 'offerNumber'>, context: DocumentSentContext): void {
    this.events.publish(
      'offer.sent',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        userId: offer.userId,
        ...toDocumentSentPayload(context),
      },
      offer.userId,
    );
  }

  /** Order confirmation of an accepted offer sent to the customer (on acceptance or by the spooler). */
  publishOfferConfirmationSent(
    offer: Pick<OfferEntity, 'id' | 'userId' | 'offerNumber' | 'confirmationNumber'>,
    context: DocumentSentContext,
  ): void {
    this.events.publish(
      'offer.confirmation.sent',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        confirmationNumber: offer.confirmationNumber ?? null,
        userId: offer.userId,
        ...toDocumentSentPayload(context),
      },
      offer.userId,
    );
  }
}
