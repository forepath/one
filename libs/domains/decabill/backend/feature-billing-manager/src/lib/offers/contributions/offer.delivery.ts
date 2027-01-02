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
import { OfferArchiveService } from '../services/offer-archive.service';
import { OfferPdfService } from '../services/offer-pdf.service';

const toRecipient = ({ id, userId, offerNumber }: OfferEntity): DocumentRecipient => ({
  userId,
  number: offerNumber ?? id,
});

/** Sends offers. */
@Injectable()
export class OfferDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    private readonly offers: OffersRepository,
    private readonly archive: OfferArchiveService,
    private readonly pdfs: OfferPdfService,
    private readonly emails: OffersEmailsService,
    private readonly events: OffersEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async getSendable(id: string): Promise<DocumentRecipient> {
    const offer = await this.offers.findByIdOrThrow(id);

    this.archive.assertOfferSendable(offer);

    return toRecipient(offer);
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.offers.claimSent(id, at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.offers.releaseSent(id, at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const offer = await this.offers.findByIdOrThrow(id);

    assertDeliveryClaim(offer.sentAt, claimedAt);

    // Revoked or answered while the job was waiting
    if (offer.status !== OfferStatus.ARCHIVED) {
      throw permanentSpoolError(`The offer is ${offer.status} and is no longer sent`);
    }

    const recipient = toRecipient(offer);

    return {
      ...recipient,
      sendEmail: async () => await this.emails.publishOfferArchived(offer, await this.archive.getStoredPdfKey(offer)),
      readLetter: async () => await this.readLetter(offer, recipient.number),
      recordSent: async (sent) => await this.recordSent(offer, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    return toLetterCover(await this.offers.findByIdOrThrow(id));
  }

  private async readLetter(offer: OfferEntity, documentNumber: string): Promise<LetterContent<Buffer>> {
    const pdf = await this.pdfs.readPdf(await this.archive.getStoredPdfKey(offer));

    return { documentNumber, documentDate: offer.archivedAt ?? null, pdfs: [pdf] };
  }

  private async recordSent(offer: OfferEntity, sent: DocumentSent): Promise<void> {
    const { id, userId, offerNumber } = offer;

    publishDocumentSent(sent, (context) => this.events.publishOfferSent(offer, context));
    await this.auditLog.log({
      ...describeDocumentSent(sent, 'offer.send', `offer ${offerNumber ?? id}`),
      offerId: id,
      userId,
      context: { adminUserId: sent.adminUserId, offerNumber },
    });
    await this.archive.afterDelivery(id);
  }
}
