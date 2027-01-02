import {
  DocumentDeliveryChannel,
  type DocumentSendPayload,
  type OpenedDocument,
  permanentSpoolError,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
} from '@decabill/output-api';
import { BadRequestException, Injectable } from '@nestjs/common';

import { PostalLettersRepository } from '../repositories/postal-letters.repository';
import { DeliverableDocumentsService } from '../services/deliverable-documents.service';
import { DocumentDeliveryService } from '../services/document-delivery.service';
import { PostalLettersService } from '../services/postal-letters.service';
import { PreferredLettersService } from '../services/preferred-letters.service';
import { readDocumentSendPayload } from '../utils/document-send-payload.utils';

/**
 * Sends a document by email or as a letter, as long as it is still marked as sent by this job. Letters in addition to
 * an email neither need nor change that mark.
 */
@Injectable()
export class DocumentSendSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly documents: DeliverableDocumentsService,
    private readonly delivery: DocumentDeliveryService,
    private readonly letters: PostalLettersService,
    private readonly postalLetters: PostalLettersRepository,
    private readonly preferredLetters: PreferredLettersService,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const payload = readDocumentSendPayload(job);
    const documentId = job.documentId as string;
    const document = await this.documents
      .getSource(payload.documentType)
      .open(documentId, payload.supplementary ? null : new Date(payload.claimedAt));

    if (payload.channel === DocumentDeliveryChannel.LETTER) return await this.sendLetter(job, payload, document);

    if (!(await document.sendEmail())) {
      throw permanentSpoolError('Customer has no billing email address; nothing was sent');
    }

    await this.recordSent(job, payload, document);
    await this.preferredLetters.sendIfPreferred({
      documentType: payload.documentType,
      documentId,
      documentNumber: document.number,
      userId: document.userId,
      adminUserId: payload.adminUserId,
    });

    return {};
  }

  async onAbandoned(job: SpooledJob): Promise<void> {
    const { supplementary, documentType, claimedAt } = readDocumentSendPayload(job);

    if (supplementary) return;

    await this.documents.getSource(documentType).release(job.documentId as string, new Date(claimedAt));
  }

  /** Only documents that are still open are sent again. They are marked as sent at once. */
  async prepareRetry(job: SpooledJob): Promise<Record<string, unknown>> {
    const payload = readDocumentSendPayload(job);
    const documentId = job.documentId as string;
    const source = this.documents.getSource(payload.documentType);

    if (payload.supplementary) {
      const { userId } = await source.open(documentId, null);

      await this.delivery.assertChannelReady(payload.channel, userId);

      // The same date gives the same key for the postal service, so nothing is posted twice
      return { ...payload };
    }

    const { userId } = await source.getSendable(documentId, true);

    await this.delivery.assertChannelReady(payload.channel, userId);

    const at = new Date();

    if (!(await source.claim(documentId, at, payload.channel))) {
      throw new BadRequestException('The document has been sent meanwhile');
    }

    const { externalLetterId: _previous, ...rest } = payload;

    return { ...rest, claimedAt: at.toISOString() };
  }

  private async sendLetter(
    job: SpooledJob,
    payload: DocumentSendPayload,
    document: OpenedDocument<Buffer>,
  ): Promise<SpoolRunResult<Buffer>> {
    const { documentType, adminUserId } = payload;
    const documentId = job.documentId as string;
    const claimedAt = new Date(payload.claimedAt);
    const existing = await this.postalLetters.findByDocumentClaim(documentType, documentId, claimedAt);

    // An earlier attempt has submitted the letter and was interrupted afterwards
    if (existing) return { payload: { externalLetterId: existing.externalId } };

    const letter = await this.letters.dispatch({
      ...(await document.readLetter()),
      documentType,
      documentId,
      userId: document.userId,
      claimedAt,
      adminUserId,
      supplementary: payload.supplementary === true,
    });

    await this.recordSent(job, payload, document);

    return { payload: { externalLetterId: letter.externalId } };
  }

  private async recordSent(
    job: SpooledJob,
    { channel, supplementary, claimedAt, adminUserId }: DocumentSendPayload,
    document: OpenedDocument<Buffer>,
  ): Promise<void> {
    await document.recordSent({
      channel,
      sentAt: supplementary ? new Date() : claimedAt,
      spoolJobId: job.id,
      supplementary: supplementary === true,
      adminUserId,
    });
  }
}
