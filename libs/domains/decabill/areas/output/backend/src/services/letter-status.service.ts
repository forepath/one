import { DocumentDeliveryChannel } from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';

import type { PostalLetterEntity } from '../entities/postal-letter.entity';
import { PostalLettersRepository } from '../repositories/postal-letters.repository';
import type { PostalWebhookResult } from '../types/letters.types';
import { referenceOfLetter } from '../utils/document-references.utils';
import { canMoveLetter, toLetterEventType } from '../utils/letters.utils';

import { DeliverableDocumentsService } from './deliverable-documents.service';
import { OutputEventsService } from './output-events.service';
import { PostalProvidersService } from './postal-providers.service';

const { ACTION_REQUIRED, CANCELLED, DELIVERED, SENT, UNDELIVERABLE } = PostalLetterStatus;

/**
 * Follows letters after they were given to the postal service. A letter that is not posted makes its document open
 * again. One that only could not be delivered does not. The action center shows those.
 */
@Injectable()
export class LetterStatusService {
  constructor(
    private readonly providers: PostalProvidersService,
    private readonly documents: DeliverableDocumentsService,
    private readonly repository: PostalLettersRepository,
    private readonly events: OutputEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  /**
   * Takes a message of a postal service. The letter tells the tenant, and the key of that tenant has to fit. Messages
   * about letters that nobody knows are accepted without any effect.
   */
  async receive(
    providerType: string,
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<PostalWebhookResult> {
    const provider = this.providers.find(providerType);

    if (!provider) throw new NotFoundException('Unknown postal provider');

    const externalId = provider.extractWebhookLetterId(rawBody);
    const letter = externalId ? await this.repository.findByProviderExternalId(provider.getType(), externalId) : null;

    if (!letter) return 'ignored';

    const header = headers[provider.getWebhookSignatureHeader()];
    const signature = Array.isArray(header) ? header[0] : header;

    return await runWithTenantId(letter.tenantId, async () => {
      if (!provider.verifyWebhookSignature(rawBody, signature)) {
        throw new UnauthorizedException('Invalid webhook signature');
      }

      const event = provider.parseWebhookEvent(rawBody);

      if (!event || event.externalLetterId !== letter.externalId) return 'ignored';

      return await this.changeStatus(letter, event.status, event.reason ?? null);
    });
  }

  private async changeStatus(
    letter: PostalLetterEntity,
    next: PostalLetterStatus,
    reason: string | null,
  ): Promise<PostalWebhookResult> {
    if (!canMoveLetter(letter.status, next)) return 'ignored';

    // Another message may have been faster
    if (!(await this.repository.transitionStatus(letter.id, letter.status, next, reason))) return 'ignored';

    const documentEffect = await this.updateDocument(letter, next);

    await this.log(letter, next, reason, documentEffect);

    const type = toLetterEventType(next);

    if (type) {
      this.events.publishLetter(type, { ...letter, status: next }, { previousStatus: letter.status, documentEffect });
    }

    return 'processed';
  }

  /** Letters in addition to an email never change the document. */
  private async updateDocument(
    { supplementary, documentType, documentId, claimedAt, status }: PostalLetterEntity,
    next: PostalLetterStatus,
  ): Promise<'released' | 'claimed' | null> {
    if (supplementary) return null;

    const source = this.documents.getSource(documentType);

    if (next === ACTION_REQUIRED || next === CANCELLED) {
      return (await source.release(documentId, claimedAt)) ? 'released' : null;
    }

    if (status !== ACTION_REQUIRED || (next !== SENT && next !== DELIVERED)) return null;

    // Posted after all. Somebody may have sent the document in the meantime.
    return (await source.claim(documentId, claimedAt, DocumentDeliveryChannel.LETTER)) ? 'claimed' : null;
  }

  private async log(
    letter: PostalLetterEntity,
    next: PostalLetterStatus,
    reason: string | null,
    documentEffect: string | null,
  ): Promise<void> {
    const document = `${this.documents.getTitle(letter.documentType).toLowerCase()} ${letter.documentNumber ?? letter.documentId}`;

    await this.auditLog.log({
      process: 'postal_letter.status',
      level: next === ACTION_REQUIRED || next === UNDELIVERABLE ? 'warn' : 'info',
      message: `Letter for ${document} is now ${next}`,
      ...referenceOfLetter(letter.documentType, letter.documentId),
      userId: letter.userId,
      context: {
        provider: letter.provider,
        externalId: letter.externalId,
        previousStatus: letter.status,
        supplementary: letter.supplementary === true,
        status: next,
        reason,
        documentEffect,
      },
    });
  }
}
