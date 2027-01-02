import {
  DocumentDeliveryChannel,
  type DocumentSendPayload,
  type PreferredLetterRequest,
  SpoolJobKind,
  SpoolOutputTarget,
} from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { buildPostalRecipient, CUSTOMERS, type CustomersApi } from '@decabill/profiles-api';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { referenceOfLetter } from '../utils/document-references.utils';

import { DeliverableDocumentsService } from './deliverable-documents.service';
import { PostalProvidersService } from './postal-providers.service';
import { SpoolerService } from './spooler.service';

/**
 * Customers who prefer letters get every document that is emailed to them by letter as well. The email decides whether
 * the document counts as sent, so a letter that fails changes nothing.
 */
@Injectable()
export class PreferredLettersService {
  private readonly logger = new Logger(PreferredLettersService.name);

  constructor(
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    private readonly providers: PostalProvidersService,
    private readonly documents: DeliverableDocumentsService,
    private readonly spooler: SpoolerService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  /** Returns the id of the job, or `null` without a letter. Never throws, the email is already on its way. */
  async sendIfPreferred(request: PreferredLetterRequest): Promise<string | null> {
    try {
      return await this.sendLetter(request);
    } catch (error) {
      const { message } = error as Error;

      this.logger.error(
        `Preferred letter for ${request.documentType} ${request.documentId} could not be spooled: ${message}`,
      );
      await this.log(request, 'error', `Preferred letter could not be spooled: ${message}`).catch(() => undefined);

      return null;
    }
  }

  private async sendLetter(request: PreferredLetterRequest): Promise<string | null> {
    const { documentType, documentId, documentNumber, adminUserId = null } = request;
    const profile = await this.customers.findByUserId(request.userId);

    if (profile?.preferredDeliveryChannel !== DocumentDeliveryChannel.LETTER) return null;

    const title = this.documents.getTitle(documentType);
    const skip = !this.providers.findDefault()
      ? 'no postal provider is configured'
      : !buildPostalRecipient(profile)
        ? 'the postal address is incomplete'
        : null;

    if (skip) {
      const name = `${title.toLowerCase()} ${documentNumber}`;

      await this.log(request, 'warn', `Preferred letter for ${name} skipped: ${skip}`);

      return null;
    }

    const payload: DocumentSendPayload = {
      documentType,
      channel: DocumentDeliveryChannel.LETTER,
      // Only names this letter. The document keeps the date of the email.
      claimedAt: new Date().toISOString(),
      adminUserId,
      supplementary: true,
    };
    const { id } = await this.spooler.create({
      kind: SpoolJobKind.DOCUMENT_SEND,
      outputTarget: SpoolOutputTarget.POSTAL,
      title: `${title} ${documentNumber} by letter (customer preference)`,
      payload,
      documentType,
      documentId,
      createdByUserId: adminUserId,
    });

    return id;
  }

  private async log(
    { documentType, documentId, userId, adminUserId = null }: PreferredLetterRequest,
    level: 'warn' | 'error',
    message: string,
  ): Promise<void> {
    await this.auditLog.log({
      process: 'postal_letter.preferred',
      level,
      message,
      ...referenceOfLetter(documentType, documentId),
      userId,
      context: { documentType, documentId, adminUserId },
    });
  }
}
