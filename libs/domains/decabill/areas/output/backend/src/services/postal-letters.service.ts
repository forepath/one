import type { LetterCover } from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi, ISSUER_PROFILES, type IssuerProfilesApi } from '@decabill/platform-api';
import { buildPostalRecipient, CUSTOMERS, type CustomersApi } from '@decabill/profiles-api';
import {
  type PostalLetterRecipient,
  type PostalProvider,
  PostalProviderError,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { FALLBACK_OUTPUT_LANGUAGE, normalizeOutputLanguage } from '@forepath/shared/backend/util-i18n';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import { OUTPUT_SETTINGS } from '../constants/output.settings';
import type { PostalLetterEntity } from '../entities/postal-letter.entity';
import { PostalLettersRepository } from '../repositories/postal-letters.repository';
import type { PostalLetterRequest } from '../types/letters.types';
import { referenceOfLetter } from '../utils/document-references.utils';
import { toLetterKey } from '../utils/letters.utils';
import { countSubmittedLetter } from '../utils/output-metrics.utils';

import { DeliverableDocumentsService } from './deliverable-documents.service';
import { LetterPdfService } from './letter-pdf.service';
import { OutputEventsService } from './output-events.service';
import { PostalProvidersService } from './postal-providers.service';

/** Creates letters and gives them to the postal service of the tenant. */
@Injectable()
export class PostalLettersService {
  private readonly logger = new Logger(PostalLettersService.name);

  constructor(
    private readonly providers: PostalProvidersService,
    private readonly pdfs: LetterPdfService,
    private readonly documents: DeliverableDocumentsService,
    private readonly repository: PostalLettersRepository,
    private readonly events: OutputEventsService,
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    @Inject(ISSUER_PROFILES) private readonly issuers: IssuerProfilesApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(OUTPUT_SETTINGS.token) private readonly settings: SettingsOf<typeof OUTPUT_SETTINGS>,
  ) {}

  /** Refuses when a letter to this customer is not possible. Called before a document is marked as sent. */
  async prepare(userId: string): Promise<{ provider: PostalProvider; recipient: PostalLetterRecipient }> {
    const provider = this.providers.findDefault();

    if (!provider) {
      throw new BadRequestException('Postal delivery is not configured (Settings → Postal delivery)');
    }

    this.issuers.assertConfigured();

    const profile = await this.customers.findByUserId(userId);
    const recipient = profile ? buildPostalRecipient(profile) : null;

    if (!recipient) {
      throw new BadRequestException(
        'The customer has no complete postal address (name, street, postal code, city and country are required)',
      );
    }

    return { provider, recipient };
  }

  /** Posts one letter. Refuses with the reason of the postal service when it does not accept it. */
  async dispatch(request: PostalLetterRequest): Promise<PostalLetterEntity> {
    const { provider, recipient } = await this.prepare(request.userId);
    const issuer = this.issuers.getConfig();
    const { postalAddressPosition: addressPosition, postalCoverPage: coverPage } = this.settings;
    const cover = await this.readCover(request);
    const language = normalizeOutputLanguage(cover.language) ?? FALLBACK_OUTPUT_LANGUAGE;
    const letter = await this.pdfs.build({
      pdfs: request.pdfs,
      documentType: request.documentType,
      documentNumber: request.documentNumber,
      documentDate: request.documentDate,
      customerReference: cover.customerReference,
      recipient,
      issuer,
      language,
      addressPosition,
      coverPage,
      duplex: provider.printsDuplex(),
      returnAddress: !(provider.printsSenderBlock?.() ?? false),
    });
    const result = await this.submit(provider, request, {
      pdf: letter.pdf,
      fileName: `${request.documentNumber.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`,
      addressPosition,
      recipient,
      idempotencyKey: toLetterKey(request.documentType, request.documentId, request.claimedAt),
    });
    const saved = await this.repository.create({
      tenantId: getRequiredTenantId(),
      userId: request.userId,
      documentType: request.documentType,
      documentId: request.documentId,
      documentNumber: request.documentNumber,
      provider: provider.getType(),
      externalId: result.externalId,
      status: result.status,
      claimedAt: request.claimedAt,
      supplementary: request.supplementary,
      coverPage,
      pageCount: result.pageCount ?? letter.pageCount,
      country: recipient.country,
      createdByUserId: request.adminUserId,
      language,
    });

    await this.logSubmitted(saved, provider);
    this.events.publishLetter('letter.submitted', saved);
    countSubmittedLetter(provider.getType());

    return saved;
  }

  private async submit(
    provider: PostalProvider,
    { documentType, documentId }: PostalLetterRequest,
    letter: Parameters<PostalProvider['sendLetter']>[0],
  ): ReturnType<PostalProvider['sendLetter']> {
    try {
      return await provider.sendLetter(letter);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      const isRetryable = !(error instanceof PostalProviderError) || error.retryable;
      const message = `The letter could not be submitted to ${provider.getDisplayName()}: ${reason}`;

      this.logger.warn(`Letter for ${documentType} ${documentId} failed (retryable: ${isRetryable}): ${reason}`);

      // The spooler tries again after other errors, but not after an answer like this
      throw isRetryable ? new Error(message) : new BadRequestException(message);
    }
  }

  private async logSubmitted(letter: PostalLetterEntity, provider: PostalProvider): Promise<void> {
    const title = this.documents.getTitle(letter.documentType).toLowerCase();

    await this.auditLog.log({
      process: 'postal_letter.submit',
      level: 'info',
      message: `Submitted ${title} ${letter.documentNumber} as a letter via ${provider.getDisplayName()}`,
      ...referenceOfLetter(letter.documentType, letter.documentId),
      userId: letter.userId,
      context: {
        adminUserId: letter.createdByUserId ?? null,
        provider: letter.provider,
        externalId: letter.externalId,
        pageCount: letter.pageCount,
        coverPage: letter.coverPage,
      },
    });
  }

  private async readCover({ documentType, documentId }: PostalLetterRequest): Promise<LetterCover> {
    try {
      return await this.documents.getSource(documentType).getLetterCover(documentId);
    } catch {
      // Better a cover page without the reference than no letter
      return { customerReference: null, language: null };
    }
  }
}
