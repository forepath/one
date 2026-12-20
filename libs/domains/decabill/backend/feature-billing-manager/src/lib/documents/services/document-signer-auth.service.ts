import { AuthService, getAuthenticationMethod, toSecondFactorProof, UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import {
  generateWithdrawalConfirmationCode,
  validateWithdrawalConfirmationCode,
} from '../../utils/withdrawal-confirmation-code.utils';
import {
  DOCUMENT_CONFIRMATION_TOKEN_TTL_MINUTES,
  DOCUMENT_SIGNING_CODE_TTL_MINUTES,
  DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS,
  DocumentEventType,
  DocumentSignerAuthMethod,
} from '../constants/document.constants';
import type { ConfirmDocumentSigningDto, DocumentSigningConfirmationMode } from '../dto/document-signing.dto';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentPartySigningRepository } from '../repositories/document-party-signing.repository';

import { DocumentNotificationsService } from './document-notifications.service';
import {
  DOCUMENT_SIGNING_CODE_RESEND_INTERVAL_MS,
  DOCUMENT_SIGNING_CODE_TTL_MINUTES_SETTING,
  DOCUMENT_SIGNING_CONFIRMATION_INVALID_MESSAGE,
  DOCUMENT_SIGNING_INVALID_CODE_MESSAGE,
  DOCUMENT_SIGNING_TOO_MANY_ATTEMPTS_MESSAGE,
  generateSigningToken,
  hashSigningToken,
  positiveIntegerSetting,
  signingTokenMatches,
} from './document-signing.utils';

/** Client details recorded with signing events and evidence. */
export interface SigningRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface IssuedSigningConfirmation {
  confirmationToken: string;
  expiresAt: Date;
  method: DocumentSignerAuthMethod;
}

/**
 * Confirms that the signer themselves uses their key, right before signing:
 * - accounts with a local password (identity `users` mode): the identity step-up (current password plus the second
 *   factor when enrolled; {@link AuthService.assertStepUp});
 * - accounts without one (OIDC, SAML, password-less) and external signers: a 6-character code emailed to the signer
 *   (encrypted at rest, limited lifetime and attempts).
 * Both end in a one-time confirmation token (SHA-256 stored, 30 minutes) that `sign` / `paper` / external `decline`
 * consume. Codes and tokens are never logged.
 */
@Injectable()
export class DocumentSignerAuthService {
  private readonly logger = new Logger(DocumentSignerAuthService.name);
  private authService: AuthService | null | undefined;

  constructor(
    private readonly parties: DocumentPartySigningRepository,
    private readonly notifications: DocumentNotificationsService,
    private readonly users: UsersRepository,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** Identity AuthService (registered by the users-mode auth module only; null in OIDC / SAML setups). */
  private identityAuth(): AuthService | null {
    if (this.authService === undefined) {
      try {
        this.authService = this.moduleRef.get(AuthService, { strict: false }) ?? null;
      } catch {
        this.authService = null;
      }
    }

    return this.authService;
  }

  /** Confirmation of an account signer: step-up for local password accounts, otherwise an emailed code. */
  async accountConfirmationMode(userId: string): Promise<DocumentSigningConfirmationMode> {
    if (getAuthenticationMethod() !== 'users' || !this.identityAuth()) {
      return 'email_code';
    }

    const user = await this.users.findByIdForTenant(userId);

    return user?.passwordHash ? 'step_up' : 'email_code';
  }

  /** Email address codes of an account go to (its login address; the party email for external signers). */
  async accountEmail(userId: string, fallback: string): Promise<string> {
    const user = await this.users.findByIdForTenant(userId);

    return user?.email?.trim() || fallback;
  }

  codeTtlMinutes(): number {
    return positiveIntegerSetting(DOCUMENT_SIGNING_CODE_TTL_MINUTES_SETTING, DOCUMENT_SIGNING_CODE_TTL_MINUTES);
  }

  /**
   * Emails a fresh code to `recipientEmail` (a still fresh code is not sent again within 30 seconds). Resets the
   * attempt counter of the new code.
   */
  async requestCode(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    recipientEmail: string,
    meta: SigningRequestMeta = {},
    now = new Date(),
  ): Promise<{ sent: boolean; expiresAt: Date }> {
    const ttlMs = this.codeTtlMinutes() * 60_000;

    if (party.otpCode && party.otpExpiresAt && party.otpExpiresAt.getTime() > now.getTime()) {
      const issuedAt = party.otpExpiresAt.getTime() - ttlMs;

      if (now.getTime() - issuedAt < DOCUMENT_SIGNING_CODE_RESEND_INTERVAL_MS) {
        return { sent: false, expiresAt: party.otpExpiresAt };
      }
    }

    const code = generateWithdrawalConfirmationCode();
    const expiresAt = new Date(now.getTime() + ttlMs);

    await this.parties.updateParty(party.id, { otpCode: code, otpExpiresAt: expiresAt, otpFailedAttempts: 0 });
    party.otpCode = code;
    party.otpExpiresAt = expiresAt;
    party.otpFailedAttempts = 0;

    await this.parties.appendEvent({
      documentId: document.id,
      partyId: party.id,
      type: DocumentEventType.CODE_SENT,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { channel: 'email' },
    });
    await this.notifications.signingCode(document, { ...party, email: recipientEmail }, code, expiresAt);

    return { sent: true, expiresAt };
  }

  /** Checks an emailed code (attempt limited) and issues the confirmation token. */
  async verifyCode(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    code: string,
    meta: SigningRequestMeta = {},
    now = new Date(),
  ): Promise<IssuedSigningConfirmation> {
    if ((party.otpFailedAttempts ?? 0) >= DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS) {
      throw new BadRequestException(DOCUMENT_SIGNING_TOO_MANY_ATTEMPTS_MESSAGE);
    }

    const valid =
      Boolean(party.otpCode) &&
      Boolean(party.otpExpiresAt && party.otpExpiresAt.getTime() > now.getTime()) &&
      validateWithdrawalConfirmationCode(code ?? '', party.otpCode);

    if (!valid) {
      const attempts = await this.parties.registerFailedCodeAttempt(party.id, DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS);

      await this.parties.appendEvent({
        documentId: document.id,
        partyId: party.id,
        type: DocumentEventType.CODE_FAILED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { attempts },
      });

      if (attempts >= DOCUMENT_SIGNING_MAX_CODE_ATTEMPTS) {
        this.logger.warn(`Signing code of party ${party.id} discarded after ${attempts} invalid attempts`);

        throw new BadRequestException(DOCUMENT_SIGNING_TOO_MANY_ATTEMPTS_MESSAGE);
      }

      throw new BadRequestException(DOCUMENT_SIGNING_INVALID_CODE_MESSAGE);
    }

    // One code, one confirmation: the code is used up.
    await this.parties.updateParty(party.id, { otpCode: null, otpExpiresAt: null, otpFailedAttempts: 0 });

    return await this.issueConfirmation(document, party, DocumentSignerAuthMethod.EMAIL_CODE, meta, now);
  }

  /** Account confirmation according to {@link accountConfirmationMode}. */
  async confirmAccount(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    principal: { userId: string; sid?: string },
    dto: ConfirmDocumentSigningDto,
    meta: SigningRequestMeta = {},
  ): Promise<IssuedSigningConfirmation> {
    const mode = await this.accountConfirmationMode(principal.userId);
    const identityAuth = this.identityAuth();

    if (mode === 'email_code' || !identityAuth) {
      if (!dto.code) {
        throw new BadRequestException(DOCUMENT_SIGNING_INVALID_CODE_MESSAGE);
      }

      return await this.verifyCode(document, party, dto.code, meta);
    }

    // Throws the identity's 401 answers (STEP_UP_REQUIRED, STEP_UP_2FA_REQUIRED / _INVALID; email factors are sent).
    await identityAuth.assertStepUp(
      { id: principal.userId, sid: principal.sid },
      { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
    );

    return await this.issueConfirmation(document, party, DocumentSignerAuthMethod.STEP_UP, meta);
  }

  private async issueConfirmation(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    method: DocumentSignerAuthMethod,
    meta: SigningRequestMeta,
    now = new Date(),
  ): Promise<IssuedSigningConfirmation> {
    const confirmationToken = generateSigningToken();
    const expiresAt = new Date(now.getTime() + DOCUMENT_CONFIRMATION_TOKEN_TTL_MINUTES * 60_000);

    await this.parties.updateParty(party.id, {
      confirmationTokenHash: hashSigningToken(confirmationToken),
      confirmationExpiresAt: expiresAt,
      confirmationMethod: method,
    });
    await this.parties.appendEvent({
      documentId: document.id,
      partyId: party.id,
      type: DocumentEventType.CODE_VERIFIED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { method },
    });

    return { confirmationToken, expiresAt, method };
  }

  /** Checks a confirmation token without using it up (early validation before expensive work). */
  assertConfirmation(party: DocumentPartyEntity, token: string | null | undefined, now = new Date()): void {
    this.confirmationMethod(party, token, now);
  }

  /**
   * Uses up the confirmation token on the (locked) party entity: clears it on the entity (the caller saves) and
   * returns the method that confirmed it.
   */
  consumeConfirmation(
    party: DocumentPartyEntity,
    token: string | null | undefined,
    now = new Date(),
  ): DocumentSignerAuthMethod {
    const method = this.confirmationMethod(party, token, now);

    party.confirmationTokenHash = null;
    party.confirmationExpiresAt = null;
    party.confirmationMethod = null;

    return method;
  }

  private confirmationMethod(
    party: DocumentPartyEntity,
    token: string | null | undefined,
    now: Date,
  ): DocumentSignerAuthMethod {
    const method = party.confirmationMethod as DocumentSignerAuthMethod | null | undefined;

    if (
      !party.confirmationExpiresAt ||
      party.confirmationExpiresAt.getTime() <= now.getTime() ||
      (method !== DocumentSignerAuthMethod.STEP_UP && method !== DocumentSignerAuthMethod.EMAIL_CODE) ||
      !signingTokenMatches(token, party.confirmationTokenHash)
    ) {
      throw new BadRequestException(DOCUMENT_SIGNING_CONFIRMATION_INVALID_MESSAGE);
    }

    return method;
  }
}
