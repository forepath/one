import {
  getTenantIdOrDefault,
  normalizeOutputLanguage,
  outputFormatter,
  type OutputLanguage,
} from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { EmployeeProfilesRepository } from '../../repositories/employee-profiles.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { SigningKeyOwnerType } from '../../signing/constants/signing.constants';
import { SigningKeysService, type LoadedSigningKey } from '../../signing/services/signing-keys.service';
import { signDetachedRaw } from '../../signing/utils/signing-crypto.util';
import { resolveTenantFrontendBaseUrl } from '../../utils/tenant-frontend-url.utils';
import {
  DEFAULT_DOCUMENT_EXPIRY_DAYS,
  DocumentEventType,
  DocumentFieldType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  DocumentSignerAuthMethod,
  DocumentStatus,
} from '../constants/document.constants';
import type {
  DocumentSigningConfirmationMode,
  DocumentSigningResultDto,
  DocumentSigningSessionDto,
} from '../dto/document-signing.dto';
import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import {
  CLEARED_PARTY_ACCESS,
  DocumentPartySigningRepository,
  type DocumentSigningTransaction,
} from '../repositories/document-party-signing.repository';
import { ExternalSignersRepository } from '../repositories/external-signers.repository';

import { DocumentCompletionService } from './document-completion.service';
import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentSignerAuthService, type SigningRequestMeta } from './document-signer-auth.service';
import {
  activeSigningTier,
  canPartyAct,
  computeSignedHash,
  consentVersion,
  DOCUMENT_SIGNING_CONSENT_TEXT_SETTING,
  DOCUMENT_SIGNING_LOCATION_MAX_LENGTH,
  DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE,
  DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH,
  generateSigningToken,
  hashSigningToken,
  isValidTimeZone,
  PAPER_SCAN_EXTENSIONS,
  type PaperScanType,
  sha256Hex,
  signingParties,
} from './document-signing.utils';

const DAY_MS = 86_400_000;
const DOCUMENT_NOT_FOUND_MESSAGE = 'Document not found';
/** Value stored in the evidence hash for image fields (signature, initials). */
const IMAGE_FIELD_VALUE = 'signed';

/** A party invited by a tier change (external parties carry their fresh signing link). */
interface PartyInvitation {
  party: DocumentPartyEntity;
  signingLink?: string;
}

/** Input of one signature (electronic or paper; by the signer or uploaded by an employee). */
export interface RecordSignatureInput {
  document: DocumentEntity;
  party: DocumentPartyEntity;
  method: DocumentSignatureMethod;
  /** Required for signer actions (the token from step-up / code verification). */
  confirmationToken?: string | null;
  /** Employee who uploads a paper signature on the signer's behalf (no signer confirmation). */
  employeeUploadUserId?: string | null;
  /** Account of the acting signer (audit). */
  actorUserId?: string | null;
  fields?: Record<string, string | boolean> | null;
  signatureImage?: Buffer | null;
  initialsImage?: Buffer | null;
  paperScan?: { buffer: Buffer; type: PaperScanType } | null;
  location?: string | null;
  timeZone: string;
  consent: boolean;
  meta: SigningRequestMeta;
}

interface StoredImage {
  storedFileId: string;
  storageKey: string;
  sha256: string;
}

/**
 * Signing phase of sent documents: tier invitations (signing order), signing sessions of accounts and external links,
 * signatures (evidence, signer key, detached signature, field values), declining, reminders and expiry. Every state
 * change that decides signing order or completion runs under the document row lock; a party signs at most once
 * (party lock + status check + unique evidence index).
 */
@Injectable()
export class DocumentSigningService {
  private readonly logger = new Logger(DocumentSigningService.name);

  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly signerAuth: DocumentSignerAuthService,
    private readonly notifications: DocumentNotificationsService,
    private readonly completion: DocumentCompletionService,
    private readonly signingKeys: SigningKeysService,
    private readonly externalSigners: ExternalSignersRepository,
    private readonly fileStorage: FileStorageService,
    private readonly storedFiles: StoredFileRegistryService,
    private readonly outputLanguage: BillingOutputLanguageService,
    private readonly auditLog: BillingAuditLogService,
    private readonly customerProfiles: CustomerProfilesRepository,
    private readonly employeeProfiles: EmployeeProfilesRepository,
  ) {}

  // ---------------------------------------------------------------------------------------------------------------
  // Invitations
  // ---------------------------------------------------------------------------------------------------------------

  /** Invites the lowest pending signing tier of a sent document (call after the send transaction committed). */
  async startSigning(documentId: string): Promise<void> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      if (tx.document.status !== DocumentStatus.IN_PROGRESS) {
        throw new ConflictException('Only documents in progress can be sent for signing');
      }

      return await this.advance(tx, await tx.listParties(), new Date());
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    await this.afterAdvance(outcome.document, outcome.invitations, outcome.allSigned);
  }

  /**
   * (Re)invites one party: a pending party of the active tier is invited, an invited one gets the invitation again
   * (external parties with a fresh link; the previous link stops working). Parties of later tiers stay pending.
   * Used for resending and after replacing a party.
   */
  async reinviteParty(documentId: string, partyId: string): Promise<{ invited: boolean }> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      if (tx.document.status !== DocumentStatus.IN_PROGRESS) {
        throw new ConflictException('Only documents in progress can be resent');
      }

      const party = await tx.lockParty(partyId);

      if (!party) {
        throw new NotFoundException('Party not found');
      }

      if (party.action !== DocumentPartyAction.SIGN) {
        return { invited: false as const };
      }

      if (
        ![DocumentPartyStatus.PENDING, DocumentPartyStatus.INVITED, DocumentPartyStatus.VIEWED].includes(party.status)
      ) {
        throw new ConflictException('This party cannot be invited anymore');
      }

      const parties = (await tx.listParties()).map((entry) => (entry.id === party.id ? party : entry));

      if (activeSigningTier(parties) !== party.signingOrder) {
        return { invited: false as const };
      }

      const invitation = await this.invite(tx, party, new Date(), party.status !== DocumentPartyStatus.PENDING);

      return { invited: true as const, document: tx.document, invitation };
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    if (!outcome.invited) {
      return { invited: false };
    }

    await this.notifyInvitations(outcome.document, [outcome.invitation]);

    return { invited: true };
  }

  /** Invalidates every signing link, code and confirmation of a document (void, decline, expiry). */
  async invalidateAccess(documentId: string): Promise<void> {
    await this.repository.clearAccess(documentId);
  }

  /** Invalidates the link, code and confirmation of one party (replaced parties). */
  async invalidatePartyAccess(partyId: string): Promise<void> {
    await this.repository.clearPartyAccess(partyId);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Sessions
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * The party of an account on a sent document (customers: kind customer, employees: kind employee). A user holding
   * several parties gets the one that can act now. 404 when there is none.
   */
  async resolveAccountParty(
    documentId: string,
    userId: string,
    kind: DocumentPartyKind.CUSTOMER | DocumentPartyKind.EMPLOYEE,
  ): Promise<{ document: DocumentEntity; party: DocumentPartyEntity; parties: DocumentPartyEntity[] }> {
    const document = await this.repository.findDocument(documentId);

    if (!document || document.status === DocumentStatus.DRAFT) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    const parties = await this.repository.listParties(documentId);
    const own = parties.filter(
      (party) =>
        party.userId === userId &&
        party.kind === kind &&
        party.action === DocumentPartyAction.SIGN &&
        party.status !== DocumentPartyStatus.REPLACED,
    );
    const party = own.find((entry) => canPartyAct(document.status, entry, parties)) ?? own[0];

    if (!party) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    return { document, party, parties };
  }

  /** Session view of a party; marks an invited party as viewed (event + notification). */
  async getSession(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    parties: DocumentPartyEntity[],
    confirmation: DocumentSigningConfirmationMode,
    meta: SigningRequestMeta = {},
  ): Promise<DocumentSigningSessionDto> {
    const canSign = canPartyAct(document.status, party, parties);

    if (canSign && party.status === DocumentPartyStatus.INVITED) {
      const viewedAt = new Date();

      await this.repository.updateParty(party.id, { status: DocumentPartyStatus.VIEWED, viewedAt });
      party.status = DocumentPartyStatus.VIEWED;
      party.viewedAt = viewedAt;
      await this.repository.appendEvent({
        documentId: document.id,
        partyId: party.id,
        type: DocumentEventType.VIEWED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      await this.notifications.partyViewed(document, party);
    }

    const language = this.languageOf(document);
    const consentText = this.consentText(language);
    const fields = await this.repository.listFields(document.id);

    return {
      documentId: document.id,
      number: document.number,
      title: document.title,
      language,
      status: document.status,
      expiresAt: document.expiresAt?.toISOString() ?? null,
      allowPaper: document.allowPaper,
      message: document.message ?? null,
      contentPageCount: document.contentPageCount ?? null,
      contentSha256: document.contentSha256 ?? null,
      party: {
        id: party.id,
        roleKey: party.roleKey ?? null,
        name: party.name,
        email: party.email,
        kind: party.kind,
        status: party.status,
        signedAt: party.signedAt?.toISOString() ?? null,
        method: party.method ?? null,
      },
      canSign,
      confirmation,
      consent: { text: consentText, version: consentVersion(consentText) },
      locationSuggestion: await this.locationSuggestion(party),
      fields: fields.map((field) => ({
        key: field.fieldKey,
        type: field.type,
        roleKey: field.roleKey,
        required: field.required,
        areas: field.areas,
        value: field.value ?? null,
        own: field.roleKey === party.roleKey,
      })),
      parties: signingParties(parties).map((entry) => ({
        id: entry.id,
        roleKey: entry.roleKey ?? null,
        name: entry.name,
        kind: entry.kind,
        status: entry.status,
        signingOrder: entry.signingOrder,
        signedAt: entry.signedAt?.toISOString() ?? null,
      })),
    };
  }

  /** The content PDF every signer signs (also the print version for paper signatures). */
  async readContent(document: DocumentEntity): Promise<Buffer> {
    if (!document.contentStorageKey) {
      throw new NotFoundException('The document content is not available');
    }

    return await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.contentStorageKey);
  }

  /** Throws unless the party can act now (document in progress, party invited, tier active). */
  assertCanAct(document: DocumentEntity, party: DocumentPartyEntity, parties: DocumentPartyEntity[]): void {
    if (!canPartyAct(document.status, party, parties)) {
      throw new ConflictException(DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Signing
  // ---------------------------------------------------------------------------------------------------------------

  /** Records a signature (electronic or paper) and moves the document on (next tier or completion). */
  async recordSignature(input: RecordSignatureInput): Promise<DocumentSigningResultDto> {
    const { document, party } = input;
    const employeeUpload = Boolean(input.employeeUploadUserId);
    const parties = await this.repository.listParties(document.id);

    this.assertCanAct(document, party, parties);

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
    const language = this.languageOf(document);
    const signedAt = new Date();
    const ownFields = (await this.repository.listFields(document.id)).filter(
      (field) => field.roleKey === party.roleKey,
    );
    const values = this.resolveFieldValues(ownFields, input, party, location, language, signedAt);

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
    const detachedSignature = await signDetachedRaw(key.material.privateKey, Buffer.from(signedHash, 'hex'));
    const consentText = employeeUpload
      ? this.translate(language, 'documentSigning.consent.employeeUpload')
      : input.method === DocumentSignatureMethod.PAPER
        ? this.translate(language, 'documentSigning.consent.paper')
        : this.consentText(language);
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
        signingKeyId: key.entity.id,
        certificateSerial: key.entity.certificateSerial,
        keyFingerprint: key.entity.fingerprint,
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

      const advanced = await this.advance(tx, current, signedAt);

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
    await this.afterAdvance(outcome.document, outcome.invitations, outcome.allSigned);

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
  }): Promise<DocumentSigningResultDto> {
    const reason = input.reason?.trim().slice(0, 1000);

    if (!reason) {
      throw new BadRequestException('reason is required');
    }

    this.assertCanAct(input.document, input.party, await this.repository.listParties(input.document.id));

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

  // ---------------------------------------------------------------------------------------------------------------
  // Jobs
  // ---------------------------------------------------------------------------------------------------------------

  async findDueReminderDocumentIds(now = new Date()): Promise<string[]> {
    return await this.repository.findDueReminderDocumentIds(now);
  }

  async findExpiredDocumentIds(now = new Date()): Promise<string[]> {
    return await this.repository.findExpiredDocumentIds(now);
  }

  /** Reminds the invited, unsigned parties of the active tier and schedules the next reminder. */
  async remind(documentId: string, now = new Date()): Promise<number> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      const document = tx.document;

      if (
        document.status !== DocumentStatus.IN_PROGRESS ||
        !document.nextReminderAt ||
        document.nextReminderAt.getTime() > now.getTime() ||
        (document.expiresAt && document.expiresAt.getTime() <= now.getTime())
      ) {
        return null;
      }

      const parties = await tx.listParties();
      const tier = activeSigningTier(parties);
      const targets = signingParties(parties).filter(
        (party) =>
          party.signingOrder === tier &&
          (party.status === DocumentPartyStatus.INVITED || party.status === DocumentPartyStatus.VIEWED),
      );
      const reminders: PartyInvitation[] = [];

      for (const party of targets) {
        const signingLink =
          party.kind === DocumentPartyKind.EXTERNAL ? this.issueLinkToken(party, document, now) : undefined;

        party.lastRemindedAt = now;
        await tx.saveParty(party);
        await tx.appendEvent({ documentId, partyId: party.id, type: DocumentEventType.REMINDED });
        reminders.push({ party, signingLink });
      }

      const interval = document.reminderIntervalDays ?? 0;

      document.nextReminderAt = interval > 0 ? new Date(now.getTime() + interval * DAY_MS) : null;
      await tx.saveDocument(document);

      return { document, reminders };
    });

    if (!outcome) {
      return 0;
    }

    for (const reminder of outcome.reminders) {
      await this.notifications.partyReminded(outcome.document, reminder.party, reminder.signingLink);
    }

    return outcome.reminders.length;
  }

  /** Expires an in-progress document past its expiry (terminal; links and codes stop working). */
  async expire(documentId: string, now = new Date()): Promise<boolean> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      const document = tx.document;

      if (
        document.status !== DocumentStatus.IN_PROGRESS ||
        !document.expiresAt ||
        document.expiresAt.getTime() > now.getTime()
      ) {
        return null;
      }

      Object.assign(document, { status: DocumentStatus.EXPIRED, expiredAt: now, nextReminderAt: null });
      await tx.saveDocument(document);
      await tx.clearAccess();
      await tx.appendEvent({ documentId, type: DocumentEventType.EXPIRED });

      return document;
    });

    if (!outcome) {
      return false;
    }

    await this.auditLog.log({
      process: 'document.expire',
      level: 'info',
      message: `Document ${outcome.number} expired`,
      correlationId: outcome.id,
      context: { documentId: outcome.id },
    });
    await this.notifications.expired(outcome);

    return true;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * After a signature (or at the start): when every signer signed, the document goes to COMPLETING (completion runs
   * after commit and is retried by its job); otherwise the pending parties of the active tier are invited.
   */
  private async advance(
    tx: DocumentSigningTransaction,
    parties: DocumentPartyEntity[],
    now: Date,
  ): Promise<{ document: DocumentEntity; invitations: PartyInvitation[]; allSigned: boolean }> {
    const tier = activeSigningTier(parties);

    if (tier === null) {
      Object.assign(tx.document, { status: DocumentStatus.COMPLETING, nextReminderAt: null });
      await tx.saveDocument(tx.document);

      return { document: tx.document, invitations: [], allSigned: true };
    }

    const pending = signingParties(parties).filter(
      (party) => party.signingOrder === tier && party.status === DocumentPartyStatus.PENDING,
    );
    const invitations: PartyInvitation[] = [];

    for (const party of pending) {
      invitations.push(await this.invite(tx, party, now, false));
    }

    const firstReminderDays = tx.document.reminderFirstDays ?? 0;

    if (pending.length > 0 && firstReminderDays > 0) {
      tx.document.nextReminderAt = new Date(now.getTime() + firstReminderDays * DAY_MS);
      await tx.saveDocument(tx.document);
    }

    return { document: tx.document, invitations, allSigned: false };
  }

  private async invite(
    tx: DocumentSigningTransaction,
    party: DocumentPartyEntity,
    now: Date,
    resent: boolean,
  ): Promise<PartyInvitation> {
    if (party.status === DocumentPartyStatus.PENDING) {
      party.status = DocumentPartyStatus.INVITED;
      party.invitedAt = now;
    }

    const signingLink =
      party.kind === DocumentPartyKind.EXTERNAL ? this.issueLinkToken(party, tx.document, now) : undefined;

    await tx.saveParty(party);
    await tx.appendEvent({
      documentId: tx.document.id,
      partyId: party.id,
      type: DocumentEventType.INVITED,
      details: { tier: party.signingOrder, resent },
    });

    return { party, signingLink };
  }

  /** New signing link of an external party (replaces the previous one; valid until the document expires). */
  private issueLinkToken(party: DocumentPartyEntity, document: DocumentEntity, now: Date): string {
    const token = generateSigningToken();

    party.accessTokenHash = hashSigningToken(token);
    party.accessTokenExpiresAt = document.expiresAt ?? new Date(now.getTime() + DEFAULT_DOCUMENT_EXPIRY_DAYS * DAY_MS);

    return `${resolveTenantFrontendBaseUrl(getTenantIdOrDefault())}/sign/${token}`;
  }

  private async afterAdvance(
    document: DocumentEntity,
    invitations: PartyInvitation[],
    allSigned: boolean,
  ): Promise<void> {
    await this.notifyInvitations(document, invitations);

    if (!allSigned) {
      return;
    }

    try {
      await this.completion.complete(document.id);
    } catch (error) {
      // The document stays COMPLETING; the completion retry job picks it up.
      this.logger.error(`Completing document ${document.id} failed: ${(error as Error).message}`);
    }
  }

  private async notifyInvitations(document: DocumentEntity, invitations: PartyInvitation[]): Promise<void> {
    for (const invitation of invitations) {
      try {
        await this.notifications.partyInvited(document, invitation.party, invitation.signingLink);
      } catch (error) {
        this.logger.error(`Inviting party ${invitation.party.id} failed: ${(error as Error).message}`);
      }
    }
  }

  /**
   * Values of the party's fields: signature / initials need their image, dates are the signing date (document
   * language, signer time zone), names default to the party name, locations to the given location, checkboxes are
   * `true` / `false` (required ones must be checked), texts at most 500 characters. Unknown keys are rejected.
   */
  private resolveFieldValues(
    fields: DocumentFieldEntity[],
    input: RecordSignatureInput,
    party: DocumentPartyEntity,
    location: string | null,
    language: OutputLanguage,
    signedAt: Date,
  ): { stored: Record<string, string | null>; hashed: Record<string, string> } {
    const given = input.fields ?? {};
    const byKey = new Map(fields.map((field) => [field.fieldKey, field]));

    for (const key of Object.keys(given)) {
      if (!byKey.has(key)) {
        throw new BadRequestException(`Unknown field ${key}`);
      }
    }

    const stored: Record<string, string | null> = {};
    const hashed: Record<string, string> = {};
    const text = (key: string): string | null => {
      const value = given[key];

      if (value === undefined || value === null) return null;

      if (typeof value !== 'string') throw new BadRequestException(`Field ${key} must be text`);

      return value.trim() || null;
    };

    for (const field of fields) {
      const key = field.fieldKey;
      let value: string | null;

      switch (field.type) {
        case DocumentFieldType.SIGNATURE:

        case DocumentFieldType.INITIALS: {
          const image = field.type === DocumentFieldType.SIGNATURE ? input.signatureImage : input.initialsImage;

          if (!image && field.required) {
            throw new BadRequestException(
              field.type === DocumentFieldType.SIGNATURE ? 'signatureImage is required' : 'initialsImage is required',
            );
          }

          stored[key] = null;
          hashed[key] = image ? IMAGE_FIELD_VALUE : '';
          continue;
        }

        case DocumentFieldType.DATE:
          value = outputFormatter(language).date(signedAt, input.timeZone);
          break;
        case DocumentFieldType.LOCATION:
          value = (text(key) ?? location)?.slice(0, DOCUMENT_SIGNING_LOCATION_MAX_LENGTH) ?? null;
          break;
        case DocumentFieldType.NAME:
          value = (text(key) ?? party.name).slice(0, DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH);
          break;

        case DocumentFieldType.CHECKBOX: {
          const raw = given[key];
          const checked = raw === true || raw === 'true';

          if (raw !== undefined && raw !== null && typeof raw !== 'boolean' && raw !== 'true' && raw !== 'false') {
            throw new BadRequestException(`Field ${key} must be true or false`);
          }

          if (field.required && !checked) {
            throw new BadRequestException(`Field ${key} must be checked`);
          }

          value = checked ? 'true' : 'false';
          break;
        }

        case DocumentFieldType.TEXT:

        default: {
          value = text(key);

          if (value && value.length > DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH) {
            throw new BadRequestException(
              `Field ${key} must not exceed ${DOCUMENT_SIGNING_TEXT_FIELD_MAX_LENGTH} characters`,
            );
          }
        }
      }

      if (field.required && !value) {
        throw new BadRequestException(`Field ${key} is required`);
      }

      stored[key] = value;
      hashed[key] = value ?? '';
    }

    return { stored, hashed };
  }

  /** Content hash, checked against the archived content PDF (frozen content must not change). */
  private async verifiedContentSha256(document: DocumentEntity): Promise<string> {
    if (!document.contentSha256) {
      throw new ConflictException('The document content is not available');
    }

    const actual = sha256Hex(await this.readContent(document));

    if (actual !== document.contentSha256) {
      this.logger.error(`Content hash mismatch of document ${document.id}`);

      throw new ConflictException('The document content changed');
    }

    return actual;
  }

  /** Signer key of the party: the account's key, or the external signer identity's key (by normalized email). */
  private async signerKey(party: DocumentPartyEntity): Promise<LoadedSigningKey> {
    const tenantId = getTenantIdOrDefault();
    const subject = { commonName: party.name, email: party.email, organization: party.company ?? undefined };

    if (party.kind === DocumentPartyKind.EXTERNAL || !party.userId) {
      const signer = await this.externalSigners.getOrCreate(party.email, party.name);

      if (party.externalSignerId !== signer.id) {
        party.externalSignerId = signer.id;
        await this.repository.updateParty(party.id, { externalSignerId: signer.id });
      }

      return await this.signingKeys.getSignerKey(tenantId, SigningKeyOwnerType.EXTERNAL_SIGNER, signer.id, subject);
    }

    return await this.signingKeys.getSignerKey(tenantId, SigningKeyOwnerType.USER, party.userId, subject);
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

  private async locationSuggestion(party: DocumentPartyEntity): Promise<string | null> {
    if (!party.userId) {
      return null;
    }

    const profile =
      party.kind === DocumentPartyKind.CUSTOMER
        ? await this.customerProfiles.findByUserId(party.userId)
        : party.kind === DocumentPartyKind.EMPLOYEE
          ? await this.employeeProfiles.findByUserId(party.userId)
          : null;

    return profile?.city?.trim() || null;
  }

  private languageOf(document: DocumentEntity): OutputLanguage {
    return normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage();
  }

  /** Consent text of the tenant (`DOCUMENT_SIGNING_CONSENT_TEXT`, per language), else the built-in text. */
  consentText(language: OutputLanguage): string {
    return (
      this.outputLanguage.localizedSetting(DOCUMENT_SIGNING_CONSENT_TEXT_SETTING, language) ||
      this.translate(language, 'documentSigning.consent.default')
    );
  }

  private translate(language: OutputLanguage, key: string): string {
    return BILLING_MESSAGES.translate(language, key);
  }
}
