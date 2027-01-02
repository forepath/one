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

import { OffersEmailsService } from '../../notifications/offers/offers-emails.service';
import { OffersEventsService } from '../../notifications/offers/offers-events.service';
import { describeDocumentSent, publishDocumentSent, toLetterCover } from '../../utils/document-delivery.utils';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferEntity } from '../entities/offer.entity';
import { OffersRepository } from '../repositories/offers.repository';
import { OfferConfirmationService } from '../services/offer-confirmation.service';
import { buildOrderConfirmationNumber } from '../services/offer-pdf-presentation.util';
import { OfferPdfService } from '../services/offer-pdf.service';

const toNumber = (offer: OfferEntity): string => offer.confirmationNumber ?? buildOrderConfirmationNumber(offer);

/** Sends the order confirmations of accepted offers. */
@Injectable()
export class OrderConfirmationDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    private readonly offers: OffersRepository,
    private readonly confirmations: OfferConfirmationService,
    private readonly pdfs: OfferPdfService,
    private readonly emails: OffersEmailsService,
    private readonly events: OffersEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async getSendable(id: string): Promise<DocumentRecipient> {
    const offer = await this.offers.findByIdOrThrow(id);

    this.confirmations.assertConfirmationSendable(offer);

    return { userId: offer.userId, number: toNumber(offer) };
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.offers.claimConfirmationSent(id, at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.offers.releaseConfirmationSent(id, at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const offer = await this.offers.findByIdOrThrow(id);

    assertDeliveryClaim(offer.confirmationSentAt, claimedAt);

    if (offer.status !== OfferStatus.ACCEPTED) {
      throw permanentSpoolError(`The offer is ${offer.status}; it has no order confirmation`);
    }

    return {
      userId: offer.userId,
      number: toNumber(offer),
      sendEmail: async () => {
        const [storageKey, fresh] = await this.readStored(offer);

        return await this.emails.publishOfferAcceptedConfirmation(fresh, storageKey);
      },
      readLetter: async () => await this.readLetter(offer),
      recordSent: async (sent) => await this.recordSent(offer, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    return toLetterCover(await this.offers.findByIdOrThrow(id));
  }

  /** Creating the PDF writes its number into the offer. */
  private async readStored(offer: OfferEntity): Promise<[string, OfferEntity]> {
    const storageKey = await this.confirmations.getStoredPdfKey(offer);

    return [storageKey, await this.offers.findByIdOrThrow(offer.id)];
  }

  private async readLetter(offer: OfferEntity): Promise<LetterContent<Buffer>> {
    const [storageKey, { confirmationNumber }] = await this.readStored(offer);

    return {
      documentNumber: confirmationNumber ?? buildOrderConfirmationNumber(offer),
      documentDate: offer.acceptedAt ?? null,
      pdfs: [await this.pdfs.readPdf(storageKey)],
    };
  }

  private async recordSent(offer: OfferEntity, sent: DocumentSent): Promise<void> {
    const { id, userId, offerNumber } = offer;
    const confirmationNumber = toNumber(offer);

    publishDocumentSent(sent, (context) => this.events.publishOfferConfirmationSent(offer, context));
    await this.auditLog.log({
      ...describeDocumentSent(sent, 'offer.confirmation_send', `order confirmation ${confirmationNumber}`),
      offerId: id,
      userId,
      context: { adminUserId: sent.adminUserId, offerNumber, confirmationNumber },
    });
  }
}
