import {
  DOCUMENT_DELIVERY,
  type DocumentDeliveryApi,
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentStatus,
} from '@decabill/documents-api';
import { FILES_API, type FilesApi } from '@decabill/files-api';
import { TENANTS, type TenantsApi, AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import {
  FALLBACK_OUTPUT_LANGUAGE,
  normalizeOutputLanguage,
  type OutputLanguage,
} from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentCompletionRepository } from '../repositories/document-completion.repository';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import type { StampSignature } from '../types/document-stamps.types';
import { sha256Hex } from '../utils/document-signing.utils';
import { documentVerifyUrl } from '../utils/document-urls.utils';
import { mapDocumentToSearchDocument } from '../utils/documents-search-document.utils';
import {
  evidenceOf,
  mergePdfs,
  shortFingerprint,
  signedDocumentStorageKey,
  signerOf,
} from '../utils/signed-document.utils';

import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentProtocolDetailsService } from './rendering/document-protocol-details.service';
import { DocumentProtocolService } from './rendering/document-protocol.service';
import { DocumentStampService } from './rendering/document-stamp.service';

/**
 * Completes a document once every signer signed: stamps the signatures and field values into the content PDF,
 * appends the protocol pages, adds one embedded signature per signer (each with the key that signed the evidence, in
 * signing order) and the platform seal last, then archives the final file in `documents/signed`.
 *
 * The status moves `in_progress` -> `completing` (claim) -> `completed`. A failure keeps `completing`; the retry job
 * takes over claims older than `DOCUMENT_COMPLETION_STALE_MS`. Only the claim owner may finalize (optimistic check on
 * the claim timestamp), so an inline completion and the job never both archive.
 */
@Injectable()
export class DocumentCompletionService {
  private readonly logger = new Logger(DocumentCompletionService.name);

  constructor(
    private readonly documents: DocumentCompletionRepository,
    private readonly events: DocumentEventsRepository,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
    private readonly stamps: DocumentStampService,
    private readonly protocol: DocumentProtocolService,
    private readonly details: DocumentProtocolDetailsService,
    @Inject(SIGNING_API) private readonly signing: SigningApi<Buffer>,
    private readonly notifications: DocumentNotificationsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(TENANTS) private readonly addresses: TenantsApi,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
    @Optional() @Inject(DOCUMENT_DELIVERY) private readonly delivery?: DocumentDeliveryApi,
  ) {}

  /**
   * Produces and archives the final signed PDF. No-op for completed documents and for claims held by another run;
   * throws when signatures are missing or the content PDF does not match its recorded hash.
   */
  async complete(documentId: string): Promise<void> {
    const document = await this.documents.findDocument({ id: documentId, tenantId: getTenantIdOrDefault() });

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    if (document.status === DocumentStatus.COMPLETED) {
      return;
    }

    if (document.status !== DocumentStatus.IN_PROGRESS && document.status !== DocumentStatus.COMPLETING) {
      throw new BadRequestException('Only documents in progress can be completed');
    }

    const parties = await this.documents.listParties(document);
    const signers = parties.filter(
      (party) => party.action === DocumentPartyAction.SIGN && party.status !== DocumentPartyStatus.REPLACED,
    );

    if (signers.length === 0 || signers.some((party) => party.status !== DocumentPartyStatus.SIGNED)) {
      throw new BadRequestException('Every signer must sign before the document is completed');
    }

    const claimedAt = await this.documents.claim(document);

    if (!claimedAt) {
      this.logger.debug(`Completion of ${document.number} is already running`);

      return;
    }

    try {
      await this.produce(document, parties, signers, claimedAt);
    } catch (error) {
      this.logger.error(`Completion of ${document.number} failed: ${(error as Error).message}`);
      await this.auditLog.log({
        process: 'document.complete',
        level: 'error',
        message: `Completing document ${document.number} failed`,
        correlationId: document.id,
        context: { documentId: document.id, number: document.number, error: (error as Error).message },
      });

      throw error;
    }
  }

  /** Documents waiting for completion: unclaimed or with a stale claim (the retry job's work list). */
  async listStuckIds(now = new Date()): Promise<string[]> {
    return await this.documents.listStuckIds(now);
  }

  private async produce(
    document: DocumentEntity,
    parties: DocumentPartyEntity[],
    signers: DocumentPartyEntity[],
    claimedAt: Date,
  ): Promise<void> {
    const tenantId = document.tenantId;
    const language: OutputLanguage = normalizeOutputLanguage(document.language) ?? FALLBACK_OUTPUT_LANGUAGE;

    if (!document.contentStorageKey || !document.contentSha256) {
      throw new BadRequestException('Document has no content PDF');
    }

    const content = await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.contentStorageKey);

    if (sha256Hex(content) !== document.contentSha256) {
      throw new Error(`Content PDF of ${document.number} does not match its recorded SHA-256`);
    }

    const evidence = await this.documents.listSignatures(document);
    const evidenceByParty = new Map(evidence.map((row) => [row.partyId, row]));
    // Signing order: actual signing time, then the configured order.
    const ordered = [...signers].sort((a, b) => {
      const at = (party: DocumentPartyEntity): number =>
        (evidenceByParty.get(party.id)?.signedAt ?? party.signedAt ?? new Date(0)).getTime();

      return at(a) - at(b) || a.signingOrder - b.signingOrder;
    });

    for (const party of ordered) {
      if (!evidenceByParty.has(party.id)) {
        throw new Error(`Signature evidence of a party of ${document.number} is missing`);
      }
    }

    const images = await this.loadImages(evidence);
    const fields = await this.documents.listFields(document);
    const stampSignatures: StampSignature[] = ordered.map((party) => {
      const row = evidenceOf(evidenceByParty, party.id);

      return {
        roleKey: party.roleKey ?? '',
        signerName: row.signerName,
        signedAt: row.signedAt,
        timeZone: row.timeZone,
        location: row.location,
        method: row.method,
        signatureIdShort: row.id.slice(0, 8),
        keyFingerprintShort: shortFingerprint(row.keyFingerprint),
        signatureImage: images.get(row.signatureImageStorageKey ?? '') ?? null,
        initialsImage: images.get(row.initialsImageStorageKey ?? '') ?? null,
      };
    });
    const stamped = await this.stamps.stamp({
      contentPdf: content,
      language,
      fields: fields.map((field) => ({
        fieldKey: field.fieldKey,
        type: field.type,
        roleKey: field.roleKey,
        areas: field.areas ?? [],
        value: field.value,
      })),
      signatures: stampSignatures,
    });
    // Document ID of the final file, printed on the protocol pages.
    const storageKey = signedDocumentStorageKey(tenantId, document.number);
    const reserved = await this.storedFiles.reserve(tenantId, FileStorageScope.documentsSigned, storageKey);
    const completedAt = new Date();
    const protocolPdf = await this.protocol.render({
      language,
      title: document.title,
      number: document.number,
      documentIdShort: reserved.shas.short,
      verifyUrl: documentVerifyUrl(this.addresses.getFrontendUrlForTenant(tenantId), reserved.shas.short),
      contentSha256: document.contentSha256,
      contentPages: document.contentPageCount ?? (await PDFDocument.load(content)).getPageCount(),
      templateLabel: await this.details.templateLabel(document),
      buildingBlocks: await this.details.buildingBlockLabels(document),
      sentAt: document.sentAt ?? null,
      completedAt,
      signatures: await this.details.listSignatures(document, ordered, evidenceByParty, images),
      copies: parties
        .filter((party) => party.action === DocumentPartyAction.CC && party.status !== DocumentPartyStatus.REPLACED)
        .map((party) => ({ name: party.name, email: party.email })),
      events: await this.details.listEvents(document, parties),
    });
    let finalPdf = await mergePdfs(stamped, protocolPdf, document.title, language);

    // Embedded signatures: each signer's key in signing order, then the platform seal.
    for (const [index, party] of ordered.entries()) {
      const row = evidenceOf(evidenceByParty, party.id);

      finalPdf = await this.signing.signPdf(finalPdf, {
        tenantId: party.tenantId,
        keyId: row.signingKeyId,
        fallback: signerOf(party, row),
        signature: {
          fieldName: `Signer-${index + 1}`,
          name: row.signerName,
          reason: `Signed ${document.number}`,
          location: row.location ?? undefined,
          contactInfo: row.signerEmail,
          signingTime: row.signedAt,
        },
      });
    }

    finalPdf = await this.signing.sealOrThrow(finalPdf, {
      tenantId,
      documentId: reserved.shas.short,
      reason: `Document seal ${document.number} (Document ID ${reserved.shas.short})`,
      signingTime: completedAt,
    });

    await this.fileStorage.writeFile(FileStorageScope.documentsSigned, storageKey, finalPdf);
    await this.storedFiles.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.documentsSigned,
      storageKey,
      content: finalPdf,
    });

    const finalSha256 = sha256Hex(finalPdf);
    const finished = await this.documents.finish(document, claimedAt, {
      status: DocumentStatus.COMPLETED,
      completedAt,
      finalStorageKey: storageKey,
      finalStoredFileId: reserved.id,
      finalSha256,
      nextReminderAt: null,
    });

    if (!finished) {
      // Another run took over (stale claim); it archives its own result under the same key.
      this.logger.warn(`Completion claim of ${document.number} was taken over; skipping finalization`);

      return;
    }

    const completed = (await this.documents.findDocument(document)) ?? document;

    await this.events.append({
      documentId: document.id,
      type: DocumentEventType.COMPLETED,
      details: { finalSha256, documentIdShort: reserved.shas.short, signers: ordered.length },
    });
    await this.auditLog.log({
      process: 'document.complete',
      level: 'info',
      message: `Completed document ${document.number}`,
      userId: document.customerUserId ?? undefined,
      correlationId: document.id,
      context: {
        documentId: document.id,
        number: document.number,
        finalSha256,
        documentIdShort: reserved.shas.short,
        signers: ordered.length,
      },
    });
    this.search?.scheduleUpsert('documents', mapDocumentToSearchDocument(completed));
    await this.notifications.completed(completed);

    // Customers who prefer letters also get the signed document posted (supplementary, like offers).
    if (completed.customerUserId) {
      await this.delivery?.sendPreferredLetter({
        id: completed.id,
        number: completed.number,
        customerUserId: completed.customerUserId,
      });
    }
  }

  /** Signature and initials images of the evidence rows (PNG, archived in `documents/signatures`). */
  private async loadImages(evidence: DocumentSignatureEntity[]): Promise<Map<string, Buffer>> {
    const images = new Map<string, Buffer>();

    for (const row of evidence) {
      for (const key of [row.signatureImageStorageKey, row.initialsImageStorageKey]) {
        if (key && !images.has(key)) {
          images.set(key, await this.fileStorage.readFile(FileStorageScope.documentSignatureImages, key));
        }
      }
    }

    return images;
  }
}
