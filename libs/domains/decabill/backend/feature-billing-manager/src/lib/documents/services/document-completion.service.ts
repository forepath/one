import { createHash } from 'node:crypto';

import { UsersRepository } from '@forepath/identity/backend';
import {
  FALLBACK_OUTPUT_LANGUAGE,
  getTenantIdOrDefault,
  normalizeOutputLanguage,
  type OutputLanguage,
} from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type * as x509 from '@peculiar/x509';
import { PDFDocument } from 'pdf-lib';
import { In, IsNull, LessThan, Repository } from 'typeorm';

import { DeliverableDocumentType } from '../../constants/document-delivery.constants';
import { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import { EmployeeProfileEntity } from '../../entities/employee-profile.entity';
import { mapDocumentToSearchDocument } from '../../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { SigningKeyOwnerType } from '../../signing/constants/signing.constants';
import { SigningKeysRepository } from '../../signing/repositories/signing-keys.repository';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import { SigningKeysService } from '../../signing/services/signing-keys.service';
import { createDetachedCmsSignature } from '../../signing/utils/cms-signature.util';
import { appendPdfSignature } from '../../signing/utils/pdf-signature.util';
import { importSigningKey, isIssuedBy, type SigningKeyMaterial } from '../../signing/utils/signing-crypto.util';
import { PreferredLetterService } from '../../spooler/preferred-letter.service';
import {
  DocumentBlockType,
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/document.constants';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentFieldEntity } from '../entities/document-field.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';

import { DocumentNotificationsService, documentVerifyUrl } from './document-notifications.service';
import { DocumentProtocolService, type ProtocolSignature } from './document-protocol.service';
import { DocumentStampService, type StampSignature } from './document-stamp.service';

/** A completion that holds its claim longer than this is taken over by the retry job. */
export const DOCUMENT_COMPLETION_STALE_MS = 10 * 60_000;

/** Storage key of the final signed PDF. */
export function buildSignedDocumentStorageKey(tenantId: string, number: string): string {
  return `${tenantId}/${number}/${number}-signed.pdf`;
}

/** The evidence row of a signed party (checked to exist before the signed PDF is built). */
function evidenceOf(evidenceByParty: Map<string, DocumentSignatureEntity>, partyId: string): DocumentSignatureEntity {
  const row = evidenceByParty.get(partyId);

  if (!row) {
    throw new Error(`Signature evidence of party ${partyId} is missing`);
  }

  return row;
}

function sha256Hex(content: Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

/** `sha256:` plus the first 16 hex characters. */
function shortFingerprint(fingerprint: string): string {
  const hex = fingerprint.replace(/^sha256:/, '');

  return `sha256:${hex.slice(0, 16)}`;
}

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
    @InjectRepository(DocumentEntity) private readonly documents: Repository<DocumentEntity>,
    @InjectRepository(DocumentPartyEntity) private readonly parties: Repository<DocumentPartyEntity>,
    @InjectRepository(DocumentFieldEntity) private readonly fields: Repository<DocumentFieldEntity>,
    @InjectRepository(DocumentSignatureEntity) private readonly signatures: Repository<DocumentSignatureEntity>,
    private readonly events: DocumentEventsRepository,
    private readonly fileStorage: FileStorageService,
    private readonly storedFiles: StoredFileRegistryService,
    private readonly stamps: DocumentStampService,
    private readonly protocol: DocumentProtocolService,
    private readonly signingKeys: SigningKeysService,
    private readonly signingKeysRepository: SigningKeysRepository,
    private readonly platformSeal: PlatformPdfSealService,
    private readonly notifications: DocumentNotificationsService,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly search?: BillingSearchIndexService,
    @Optional() private readonly users?: UsersRepository,
    @Optional()
    @InjectRepository(DocumentTemplateEntity)
    private readonly templates?: Repository<DocumentTemplateEntity>,
    @Optional()
    @InjectRepository(DocumentTemplateVersionEntity)
    private readonly templateVersions?: Repository<DocumentTemplateVersionEntity>,
    @Optional()
    @InjectRepository(DocumentBuildingBlockEntity)
    private readonly buildingBlocks?: Repository<DocumentBuildingBlockEntity>,
    @Optional()
    @InjectRepository(CustomerProfileEntity)
    private readonly customerProfiles?: Repository<CustomerProfileEntity>,
    @Optional()
    @InjectRepository(EmployeeProfileEntity)
    private readonly employeeProfiles?: Repository<EmployeeProfileEntity>,
    @Optional() private readonly preferredLetter?: PreferredLetterService,
  ) {}

  /**
   * Produces and archives the final signed PDF. No-op for completed documents and for claims held by another run;
   * throws when signatures are missing or the content PDF does not match its recorded hash.
   */
  async complete(documentId: string): Promise<void> {
    const tenantId = getTenantIdOrDefault();
    const document = await this.documents.findOne({ where: { id: documentId, tenantId } });

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    if (document.status === DocumentStatus.COMPLETED) {
      return;
    }

    if (document.status !== DocumentStatus.IN_PROGRESS && document.status !== DocumentStatus.COMPLETING) {
      throw new BadRequestException('Only documents in progress can be completed');
    }

    const parties = await this.parties.find({ where: { tenantId, documentId } });
    const signers = parties.filter(
      (party) => party.action === DocumentPartyAction.SIGN && party.status !== DocumentPartyStatus.REPLACED,
    );

    if (signers.length === 0 || signers.some((party) => party.status !== DocumentPartyStatus.SIGNED)) {
      throw new BadRequestException('Every signer must sign before the document is completed');
    }

    const claimedAt = await this.claim(document);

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
  async findStuckDocumentIds(now = new Date()): Promise<string[]> {
    const base = { tenantId: getTenantIdOrDefault(), status: DocumentStatus.COMPLETING };
    const rows = await this.documents.find({
      where: [
        { ...base, completionClaimedAt: IsNull() },
        { ...base, completionClaimedAt: LessThan(new Date(now.getTime() - DOCUMENT_COMPLETION_STALE_MS)) },
      ],
      select: { id: true },
      order: { updatedAt: 'ASC' },
      take: 100,
    });

    return rows.map((row) => row.id);
  }

  /**
   * Claims the completion: from `in_progress`, or a `completing` document that is unclaimed (the signing transaction
   * moved it there) or whose claim is stale. Atomic: of concurrent runs (inline and retry job) exactly one wins.
   */
  private async claim(document: DocumentEntity): Promise<Date | null> {
    const claimedAt = new Date();
    const staleBefore = new Date(claimedAt.getTime() - DOCUMENT_COMPLETION_STALE_MS);
    const base = { id: document.id, tenantId: document.tenantId };
    const claimable = [
      { ...base, status: DocumentStatus.IN_PROGRESS },
      { ...base, status: DocumentStatus.COMPLETING, completionClaimedAt: IsNull() },
      { ...base, status: DocumentStatus.COMPLETING, completionClaimedAt: LessThan(staleBefore) },
    ];

    for (const where of claimable) {
      const result = await this.documents.update(where, {
        status: DocumentStatus.COMPLETING,
        completionClaimedAt: claimedAt,
      });

      if (result.affected) {
        return claimedAt;
      }
    }

    return null;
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

    const evidence = await this.signatures.find({ where: { tenantId, documentId: document.id } });
    const evidenceByParty = new Map(evidence.map((row) => [row.partyId, row]));
    // Signing order: actual signing time, then the configured order.
    const ordered = [...signers].sort((a, b) => {
      const at = (party: DocumentPartyEntity) =>
        (evidenceByParty.get(party.id)?.signedAt ?? party.signedAt ?? new Date(0)).getTime();

      return at(a) - at(b) || a.signingOrder - b.signingOrder;
    });

    for (const party of ordered) {
      if (!evidenceByParty.has(party.id)) {
        throw new Error(`Signature evidence of a party of ${document.number} is missing`);
      }
    }

    const images = await this.loadImages(evidence);
    const fields = await this.fields.find({ where: { tenantId, documentId: document.id } });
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
    const storageKey = buildSignedDocumentStorageKey(tenantId, document.number);
    const reserved = await this.storedFiles.reserve(tenantId, FileStorageScope.documentsSigned, storageKey);
    const completedAt = new Date();
    const protocolPdf = await this.protocol.render({
      language,
      title: document.title,
      number: document.number,
      documentIdShort: reserved.shas.short,
      verifyUrl: documentVerifyUrl(reserved.shas.short, tenantId),
      contentSha256: document.contentSha256,
      contentPages: document.contentPageCount ?? (await PDFDocument.load(content)).getPageCount(),
      templateLabel: await this.templateLabel(document),
      buildingBlocks: await this.buildingBlockLabels(document),
      sentAt: document.sentAt ?? null,
      completedAt,
      signatures: await this.protocolSignatures(document, ordered, evidenceByParty, images),
      copies: parties
        .filter((party) => party.action === DocumentPartyAction.CC && party.status !== DocumentPartyStatus.REPLACED)
        .map((party) => ({ name: party.name, email: party.email })),
      events: await this.protocolEvents(document, parties),
    });
    let finalPdf = await mergePdfs(stamped, protocolPdf, document.title, language);

    // Embedded signatures: each signer's key in signing order, then the platform seal.
    for (const [index, party] of ordered.entries()) {
      const row = evidenceOf(evidenceByParty, party.id);
      const key = await this.signerKey(party, row);

      finalPdf = await appendPdfSignature(
        finalPdf,
        {
          fieldName: `Signer-${index + 1}`,
          name: row.signerName,
          reason: `Signed ${document.number}`,
          location: row.location ?? undefined,
          contactInfo: row.signerEmail,
          signingTime: row.signedAt,
        },
        (bytes) => createDetachedCmsSignature(bytes, key.material, key.chain),
      );
    }

    finalPdf = await this.platformSeal.sealOrThrow(finalPdf, {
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
    const finalized = await this.documents.update(
      { id: document.id, tenantId, status: DocumentStatus.COMPLETING, completionClaimedAt: claimedAt },
      {
        status: DocumentStatus.COMPLETED,
        completedAt,
        finalStorageKey: storageKey,
        finalStoredFileId: reserved.id,
        finalSha256,
        nextReminderAt: null,
      },
    );

    if (!finalized.affected) {
      // Another run took over (stale claim); it archives its own result under the same key.
      this.logger.warn(`Completion claim of ${document.number} was taken over; skipping finalization`);

      return;
    }

    const completed = (await this.documents.findOne({ where: { id: document.id, tenantId } })) ?? document;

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
      await this.preferredLetter?.sendIfPreferred({
        documentType: DeliverableDocumentType.SIGNED_DOCUMENT,
        documentId: completed.id,
        documentNumber: completed.number,
        userId: completed.customerUserId,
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

  /**
   * The key that signed the party's evidence (embedded signatures use the same key on the signer's behalf); falls
   * back to the party's active signer key when that row cannot be loaded.
   */
  private async signerKey(
    party: DocumentPartyEntity,
    evidence: DocumentSignatureEntity,
  ): Promise<{ material: SigningKeyMaterial; chain: x509.X509Certificate[] }> {
    const tenantId = party.tenantId;
    const row = await this.signingKeysRepository.findById(tenantId, evidence.signingKeyId);
    let material: SigningKeyMaterial;

    if (row?.privateKey) {
      material = await importSigningKey({
        privateKeyPkcs8: row.privateKey,
        publicKeySpki: row.publicKey,
        certificatePem: row.certificatePem,
      });
    } else {
      const ownerType =
        party.kind === DocumentPartyKind.EXTERNAL ? SigningKeyOwnerType.EXTERNAL_SIGNER : SigningKeyOwnerType.USER;
      const ownerId = party.kind === DocumentPartyKind.EXTERNAL ? party.externalSignerId : party.userId;

      if (!ownerId) {
        throw new Error('Signer key owner of a party is unknown');
      }

      material = (
        await this.signingKeys.getSignerKey(tenantId, ownerType, ownerId, {
          commonName: evidence.signerName,
          email: evidence.signerEmail,
        })
      ).material;
    }

    const roots = await this.signingKeys.trustedRoots(tenantId);
    const chain: x509.X509Certificate[] = [];

    for (const root of roots) {
      if (await isIssuedBy(material.certificate, root)) {
        chain.push(root);
        break;
      }
    }

    return { material, chain };
  }

  private async templateLabel(document: DocumentEntity): Promise<string | null> {
    if (!document.templateVersionId || !this.templateVersions || !this.templates) {
      return null;
    }

    const version = await this.templateVersions.findOne({
      where: { id: document.templateVersionId, tenantId: document.tenantId },
    });
    const template = version
      ? await this.templates.findOne({ where: { id: version.templateId, tenantId: document.tenantId } })
      : null;

    return template && version ? `${template.number} v${version.version} (${template.name})` : null;
  }

  private async buildingBlockLabels(document: DocumentEntity): Promise<string[]> {
    const used = (document.frozenDefinition?.blocks ?? []).flatMap((block) =>
      block.type === DocumentBlockType.BUILDING_BLOCK ? [block] : [],
    );

    if (!used.length || !this.buildingBlocks) {
      return [];
    }

    const rows = await this.buildingBlocks.find({
      where: { tenantId: document.tenantId, id: In([...new Set(used.map((block) => block.buildingBlockId))]) },
    });
    const numbers = new Map(rows.map((row) => [row.id, row.number]));
    const labels = used.map((block) => {
      const number = numbers.get(block.buildingBlockId) ?? block.buildingBlockId.slice(0, 8);

      return block.version ? `${number} v${block.version}` : number;
    });

    return [...new Set(labels)];
  }

  private async protocolSignatures(
    document: DocumentEntity,
    ordered: DocumentPartyEntity[],
    evidenceByParty: Map<string, DocumentSignatureEntity>,
    images: Map<string, Buffer>,
  ): Promise<ProtocolSignature[]> {
    const roleLabels = new Map(
      (document.frozenDefinition?.roles ?? document.definition?.roles ?? []).map((role) => [role.key, role.label]),
    );
    const result: ProtocolSignature[] = [];

    for (const party of ordered) {
      const row = evidenceOf(evidenceByParty, party.id);

      result.push({
        partyId: party.id,
        roleLabel: roleLabels.get(party.roleKey ?? '') ?? party.roleKey ?? '',
        kind: party.kind,
        accountNumber: await this.accountNumber(party),
        name: row.signerName,
        email: row.signerEmail,
        signedAt: row.signedAt,
        timeZone: row.timeZone,
        location: row.location,
        method: row.method,
        authMethod: row.authMethod,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        signatureId: row.id,
        keyFingerprint: row.keyFingerprint,
        certificateSerial: row.certificateSerial,
        consentVersion: row.consentVersion,
        uploadedByName: row.uploadedByUserId ? await this.userLabel(row.uploadedByUserId) : null,
        signatureImage: images.get(row.signatureImageStorageKey ?? '') ?? null,
      });
    }

    return result;
  }

  private async accountNumber(party: DocumentPartyEntity): Promise<string | null> {
    if (!party.userId) {
      return null;
    }

    if (party.kind === DocumentPartyKind.CUSTOMER && this.customerProfiles) {
      return (await this.customerProfiles.findOne({ where: { userId: party.userId } }))?.customerNumber ?? null;
    }

    if (party.kind === DocumentPartyKind.EMPLOYEE && this.employeeProfiles) {
      return (
        (await this.employeeProfiles.findOne({ where: { tenantId: party.tenantId, userId: party.userId } }))
          ?.employeeNumber ?? null
      );
    }

    return null;
  }

  private async userLabel(userId: string): Promise<string> {
    const user = await this.users?.findByIdForTenant(userId);

    return user?.email ?? userId;
  }

  private async protocolEvents(
    document: DocumentEntity,
    parties: DocumentPartyEntity[],
  ): Promise<Array<{ type: DocumentEventType; at: Date; partyName?: string | null; ipAddress?: string | null }>> {
    const names = new Map(parties.map((party) => [party.id, party.name]));

    return (await this.events.listForDocument(document.id)).map((event) => ({
      type: event.type,
      at: event.createdAt,
      partyName: event.partyId ? (names.get(event.partyId) ?? null) : null,
      ipAddress: event.ipAddress ?? null,
    }));
  }
}

/** Content pages followed by the protocol pages, one classic-xref file (ready for incremental signatures). */
export async function mergePdfs(
  content: Uint8Array,
  protocol: Uint8Array,
  title: string,
  language: OutputLanguage,
): Promise<Buffer> {
  const merged = await PDFDocument.load(content, { updateMetadata: false });
  const appendix = await PDFDocument.load(protocol);
  const pages = await merged.copyPages(appendix, appendix.getPageIndices());

  pages.forEach((page) => merged.addPage(page));
  merged.setTitle(title);
  merged.setLanguage(language);
  merged.setProducer('Decabill');

  return Buffer.from(await merged.save({ useObjectStreams: false, addDefaultPage: false }));
}
