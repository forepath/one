import {
  DocumentEventType,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  type DocumentSigningResult,
  DocumentStatus,
} from '@decabill/documents-api';
import { FILES_API, type FilesApi } from '@decabill/files-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { type SignerKeyRecord, SIGNING_API, type SigningApi, SigningKeyOwnerType } from '@decabill/signing-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  DOCUMENT_SIGNING_LOCATION_MAX_LENGTH,
  DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE,
  PAPER_SCAN_EXTENSIONS,
} from '../../constants/document-signing.constants';
import { DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import { CLEARED_PARTY_ACCESS } from '../../constants/party-access.constants';
import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { DocumentPartySigningRepository } from '../../repositories/document-party-signing.repository';
import { ExternalSignersRepository } from '../../repositories/external-signers.repository';
import type { RecordSignatureInput, SigningRequestMeta } from '../../types/document-signatures.types';
import {
  canPartyAct,
  computeSignedHash,
  consentVersion,
  isValidTimeZone,
  sha256Hex,
} from '../../utils/document-signing.utils';
import { resolveFieldValues } from '../../utils/field-values.utils';
import { DocumentNotificationsService } from '../document-notifications.service';

import { DocumentInvitationsService } from './document-invitations.service';
import { DocumentSignerAuthService } from './document-signer-auth.service';
import { DocumentSigningSessionsService } from './document-signing-sessions.service';

const DOCUMENT_NOT_FOUND_MESSAGE = 'Document not found';

interface StoredImage {
  storedFileId: string;
  storageKey: string;
  sha256: string;
}

/**
 * Signatures (evidence, signer key, detached signature, field values) and declining. Every change that decides the
 * signing order or completion runs under the row lock of the document; a party signs at most once (party lock, status
 * check and unique evidence).
 */
@Injectable()
export class DocumentSigningService {
  private readonly logger = new Logger(DocumentSigningService.name);

  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly sessions: DocumentSigningSessionsService,
    private readonly invitations: DocumentInvitationsService,
    private readonly signerAuth: DocumentSignerAuthService,
    private readonly notifications: DocumentNotificationsService,
    @Inject(SIGNING_API) private readonly signing: SigningApi<Buffer>,
    private readonly externalSigners: ExternalSignersRepository,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  /** Records a signature (electronic or paper) and moves the document on (next tier or completion). */
  async recordSignature(input: RecordSignatureInput): Promise<DocumentSigningResult> {
    const { document, party } = input;
    const employeeUpload = Boolean(input.employeeUploadUserId);
    const parties = await this.repository.listParties(document.id);

    this.sessions.assertCanAct(document, party, parties);

    if (!employeeUpload) {
      this.signerAuth.assertConfirmation(party, input.confirmationToken);

      if (input.consent !== true) {
        throw new BadRequestException('consent must be given');
      }
    }

    if (!isValidTimeZone(input.timeZone)) {
      throw new BadRequestException('timeZone must be a valid IANA time zone');
    }

    const location = input.location?.trim().slice(0, DOCUMENT_SIGNING_LOCATION_MAX_LENGTH) || null;
    const language = this.sessions.languageOf(document);
    const signedAt = new Date();
    const ownFields = (await this.repository.listFields(document.id)).filter(
      (field) => field.roleKey === party.roleKey,
    );
    const values = resolveFieldValues({
      fields: ownFields,
      given: input.fields ?? {},
      hasSignature: Boolean(input.signatureImage),
      hasInitials: Boolean(input.initialsImage),
      partyName: party.name,
      location,
      language,
      timeZone: input.timeZone,
      signedAt,
    });

    if (input.method === DocumentSignatureMethod.PAPER && !input.paperScan) {
      throw new BadRequestException('scan is required for paper signatures');
    }

    if (input.method === DocumentSignatureMethod.PAPER && !input.signatureImage) {
      throw new BadRequestException('signature (cropped from the scan) is required for paper signatures');
    }

    const contentSha256 = await this.verifiedContentSha256(document);
    const key = await this.signerKey(party);
    const tenantId = getTenantIdOrDefault();
    const base = `${tenantId}/${document.number}/${party.id}`;
    const signatureImage = input.signatureImage
      ? await this.store(FileStorageScope.documentSignatureImages, `${base}-signature.png`, input.signatureImage)
      : null;
    const initialsImage = input.initialsImage
      ? await this.store(FileStorageScope.documentSignatureImages, `${base}-initials.png`, input.initialsImage)
      : null;
    const paperScan = input.paperScan
      ? await this.store(
          FileStorageScope.documentPaperScans,
          `${base}-paper.${PAPER_SCAN_EXTENSIONS[input.paperScan.type]}`,
          input.paperScan.buffer,
        )
      : null;
    const signedHash = computeSignedHash({
      documentId: document.id,
      partyId: party.id,
      contentSha256,
      method: input.method,
      fields: values.hashed,
      signatureImageSha256: signatureImage?.sha256,
      initialsImageSha256: initialsImage?.sha256,
      paperScanSha256: paperScan?.sha256,
      signedAt,
    });
    const detachedSignature = await this.signing.signDetached(
      getTenantIdOrDefault(),
      key.id,
      Buffer.from(signedHash, 'hex'),
    );
    const consentText = employeeUpload
      ? DOCUMENT_TEXTS.translate(language, 'documentSigning.consent.employeeUpload')
      : input.method === DocumentSignatureMethod.PAPER
        ? DOCUMENT_TEXTS.translate(language, 'documentSigning.consent.paper')
        : this.sessions.consentText(language);
    const outcome = await this.repository.inDocumentTransaction(document.id, async (tx) => {
      const locked = await tx.lockParty(party.id);
      const current = (await tx.listParties()).map((entry) => (locked && entry.id === locked.id ? locked : entry));

      if (!locked || !canPartyAct(tx.document.status, locked, current)) {
        throw new ConflictException(DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE);
      }

      if (tx.document.contentSha256 !== contentSha256) {
        throw new ConflictException('The document content changed');
      }

      const authMethod = employeeUpload
        ? DocumentSignerAuthMethod.EMPLOYEE_UPLOAD
        : this.signerAuth.consumeConfirmation(locked, input.confirmationToken, signedAt);
      const signature = await tx.insertSignature({
        partyId: locked.id,
        signingKeyId: key.id,
        certificateSerial: key.certificateSerial,
        keyFingerprint: key.fingerprint,
        contentSha256,
        signedHash,
        detachedSignature,
        signatureImageStoredFileId: signatureImage?.storedFileId ?? null,
        signatureImageStorageKey: signatureImage?.storageKey ?? null,
        initialsImageStoredFileId: initialsImage?.storedFileId ?? null,
        initialsImageStorageKey: initialsImage?.storageKey ?? null,
        signerName: locked.name,
        signerEmail: locked.email,
        location,
        timeZone: input.timeZone,
        ipAddress: input.meta.ipAddress?.slice(0, 64) ?? null,
        userAgent: input.meta.userAgent?.slice(0, 512) ?? null,
        authMethod,
        consentText,
        consentVersion: consentVersion(consentText),
        method: input.method,
        paperScanStoredFileId: paperScan?.storedFileId ?? null,
        paperScanStorageKey: paperScan?.storageKey ?? null,
        uploadedByUserId: input.employeeUploadUserId ?? null,
        signedAt,
      });
      const fields = (await tx.listFields()).filter((field) => field.roleKey === locked.roleKey);

      for (const field of fields) {
        if (field.fieldKey in values.stored) {
          field.value = values.stored[field.fieldKey];
          field.filledAt = signedAt;
        }
      }

      await tx.saveFields(fields);

      Object.assign(locked, {
        status: DocumentPartyStatus.SIGNED,
        signedAt,
        method: input.method,
        otpCode: null,
        otpExpiresAt: null,
        otpFailedAttempts: 0,
      });
      await tx.saveParty(locked);

      if (input.method === DocumentSignatureMethod.PAPER) {
        await tx.appendEvent({
          documentId: document.id,
          partyId: locked.id,
          type: DocumentEventType.PAPER_UPLOADED,
          actorUserId: input.employeeUploadUserId ?? input.actorUserId ?? null,
          ipAddress: input.meta.ipAddress,
          userAgent: input.meta.userAgent,
          details: { byEmployee: employeeUpload },
        });
      }

      await tx.appendEvent({
        documentId: document.id,
        partyId: locked.id,
        type: DocumentEventType.SIGNED,
        actorUserId: input.employeeUploadUserId ?? input.actorUserId ?? null,
        ipAddress: input.meta.ipAddress,
        userAgent: input.meta.userAgent,
        details: { method: input.method, authMethod, signatureId: signature.id },
      });

      const advanced = await this.invitations.advance(tx, current, signedAt);

      return { ...advanced, party: locked, signatureId: signature.id };
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    await this.auditLog.log({
      process: input.method === DocumentSignatureMethod.PAPER ? 'document.paper' : 'document.sign',
      level: 'info',
      message: `Party ${outcome.party.id} signed document ${document.number} (${input.method})`,
      userId: input.employeeUploadUserId ?? input.actorUserId ?? undefined,
      correlationId: document.id,
      context: { documentId: document.id, partyId: outcome.party.id, signatureId: outcome.signatureId },
    });
    await this.notifications.partySigned(outcome.document, outcome.party);
    await this.invitations.announce(outcome);

    return {
      documentId: document.id,
      partyId: outcome.party.id,
      partyStatus: outcome.party.status,
      documentStatus: outcome.document.status,
      signatureId: outcome.signatureId,
    };
  }

  /** Declines the document (terminal): every link and code stops working. */
  async decline(input: {
    document: DocumentEntity;
    party: DocumentPartyEntity;
    reason: string;
    /** External signers confirm with their code first. */
    confirmationToken?: string | null;
    requireConfirmation: boolean;
    actorUserId?: string | null;
    meta: SigningRequestMeta;
  }): Promise<DocumentSigningResult> {
    const reason = input.reason?.trim().slice(0, 1000);

    if (!reason) {
      throw new BadRequestException('reason is required');
    }

    this.sessions.assertCanAct(input.document, input.party, await this.repository.listParties(input.document.id));

    if (input.requireConfirmation) {
      this.signerAuth.assertConfirmation(input.party, input.confirmationToken);
    }

    const outcome = await this.repository.inDocumentTransaction(input.document.id, async (tx) => {
      const locked = await tx.lockParty(input.party.id);
      const current = (await tx.listParties()).map((entry) => (locked && entry.id === locked.id ? locked : entry));

      if (!locked || !canPartyAct(tx.document.status, locked, current)) {
        throw new ConflictException(DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE);
      }

      const now = new Date();

      if (input.requireConfirmation) {
        this.signerAuth.consumeConfirmation(locked, input.confirmationToken, now);
      }

      await tx.clearAccess();
      Object.assign(locked, CLEARED_PARTY_ACCESS, {
        status: DocumentPartyStatus.DECLINED,
        declinedAt: now,
        declineReason: reason,
      });
      await tx.saveParty(locked);
      Object.assign(tx.document, { status: DocumentStatus.DECLINED, declinedAt: now, nextReminderAt: null });
      await tx.saveDocument(tx.document);
      await tx.appendEvent({
        documentId: tx.document.id,
        partyId: locked.id,
        type: DocumentEventType.DECLINED,
        actorUserId: input.actorUserId ?? null,
        ipAddress: input.meta.ipAddress,
        userAgent: input.meta.userAgent,
        details: { reason },
      });

      return { document: tx.document, party: locked };
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    await this.auditLog.log({
      process: 'document.decline',
      level: 'info',
      message: `Party ${outcome.party.id} declined document ${outcome.document.number}`,
      userId: input.actorUserId ?? undefined,
      correlationId: outcome.document.id,
      context: { documentId: outcome.document.id, partyId: outcome.party.id },
    });
    await this.notifications.partyDeclined(outcome.document, outcome.party);

    return {
      documentId: outcome.document.id,
      partyId: outcome.party.id,
      partyStatus: outcome.party.status,
      documentStatus: outcome.document.status,
    };
  }

  /** Content hash, checked against the archived content PDF (frozen content must not change). */
  private async verifiedContentSha256(document: DocumentEntity): Promise<string> {
    if (!document.contentSha256) {
      throw new ConflictException('The document content is not available');
    }

    const actual = sha256Hex(await this.sessions.readContent(document));

    if (actual !== document.contentSha256) {
      this.logger.error(`Content hash mismatch of document ${document.id}`);

      throw new ConflictException('The document content changed');
    }

    return actual;
  }

  /** Signer key of the party: the account's key, or the external signer identity's key (by normalized email). */
  private async signerKey(party: DocumentPartyEntity): Promise<SignerKeyRecord> {
    const tenantId = getTenantIdOrDefault();
    const subject = { commonName: party.name, email: party.email, organization: party.company ?? undefined };

    if (party.kind === DocumentPartyKind.EXTERNAL || !party.userId) {
      const signer = await this.externalSigners.getOrCreate(party.email, party.name);

      if (party.externalSignerId !== signer.id) {
        party.externalSignerId = signer.id;
        await this.repository.updateParty(party.id, { externalSignerId: signer.id });
      }

      return await this.signing.getSignerKey(tenantId, SigningKeyOwnerType.EXTERNAL_SIGNER, signer.id, subject);
    }

    return await this.signing.getSignerKey(tenantId, SigningKeyOwnerType.USER, party.userId, subject);
  }

  private async store(scope: string, storageKey: string, content: Buffer): Promise<StoredImage> {
    await this.fileStorage.writeFile(scope as never, storageKey, content);

    const row = await this.storedFiles.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope,
      storageKey,
      content,
    });

    return { storedFileId: row.id, storageKey, sha256: sha256Hex(content) };
  }
}
