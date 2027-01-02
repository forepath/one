import { CUSTOMER_EMAILS, type CustomerEmailsApi } from '@decabill/notifications-api';
import {
  type DeliverableDocumentType,
  DocumentDeliveryChannel,
  type DocumentSendPayload,
  type SendDocumentRequest,
  type SpooledDeliveryChannel,
  SpoolJobKind,
  SpoolOutputTarget,
} from '@decabill/output-api';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type { SpoolJobEntity } from '../entities/spool-job.entity';

import { DeliverableDocumentsService } from './deliverable-documents.service';
import { PostalLettersService } from './postal-letters.service';
import { SpoolerService } from './spooler.service';

const LETTER = DocumentDeliveryChannel.LETTER;

/**
 * Sends documents when somebody asks for it. The document is marked as sent at once, so that nobody sends it twice.
 * The job does the rest. When it fails or is cancelled, the document is open again.
 */
@Injectable()
export class DocumentDeliveryService {
  constructor(
    private readonly spooler: SpoolerService,
    private readonly documents: DeliverableDocumentsService,
    private readonly letters: PostalLettersService,
    @Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi,
  ) {}

  async send({ documentType, documentId, channel, adminUserId }: SendDocumentRequest): Promise<SpoolJobEntity> {
    if (!this.documents.find(documentType)) {
      throw new BadRequestException(`Documents of the kind ${documentType} cannot be sent`);
    }

    const source = this.documents.getSource(documentType);
    const title = this.documents.getTitle(documentType);
    const { userId, number } = await source.getSendable(documentId);

    await this.assertChannelReady(channel, userId);

    const at = new Date();

    if (!(await source.claim(documentId, at, channel))) {
      throw new BadRequestException(`${title} has already been sent`);
    }

    const payload: DocumentSendPayload = {
      documentType,
      channel,
      claimedAt: at.toISOString(),
      adminUserId: adminUserId ?? null,
    };

    try {
      return await this.createJob(`${title} ${number}`, documentType, documentId, payload);
    } catch (error) {
      await source.release(documentId, at);

      throw error;
    }
  }

  /** Refuses when the customer cannot get anything this way. */
  async assertChannelReady(channel: SpooledDeliveryChannel, userId: string): Promise<void> {
    if (channel === LETTER) {
      await this.letters.prepare(userId);

      return;
    }

    if (!(await this.emails.hasRecipient(userId))) {
      throw new BadRequestException('Customer has no billing email address; nothing was sent');
    }
  }

  private async createJob(
    name: string,
    documentType: DeliverableDocumentType,
    documentId: string,
    payload: DocumentSendPayload,
  ): Promise<SpoolJobEntity> {
    const isLetter = payload.channel === LETTER;

    return await this.spooler.create({
      kind: SpoolJobKind.DOCUMENT_SEND,
      outputTarget: isLetter ? SpoolOutputTarget.POSTAL : SpoolOutputTarget.EMAIL,
      title: `${name} by ${isLetter ? 'letter' : 'email'}`,
      payload,
      documentType,
      documentId,
      createdByUserId: payload.adminUserId,
    });
  }
}
