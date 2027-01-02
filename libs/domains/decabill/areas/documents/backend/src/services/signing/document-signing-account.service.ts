import {
  DocumentSignatureMethod,
  type DocumentSigningCodeResponse,
  type DocumentSigningConfirmation,
  type DocumentSigningResult,
  type DocumentSigningSession,
} from '@decabill/documents-api';
import { BadRequestException, Injectable } from '@nestjs/common';

import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  PaperSignatureDto,
  PaperSignatureFiles,
  SignDocumentDto,
} from '../../dto/document-signing.dto';
import type { AccountSigner, SigningRequestMeta } from '../../types/document-signatures.types';
import { decodeSignatureImage } from '../../utils/document-signing.utils';

import { DocumentPaperService } from './document-paper.service';
import { DocumentSignerAuthService } from './document-signer-auth.service';
import { DocumentSigningSessionsService } from './document-signing-sessions.service';
import { DocumentSigningService } from './document-signing.service';

/** Signing flows of account signers (`/documents/:id/signing...`, `/admin/billing/documents/:id/signing...`). */
@Injectable()
export class DocumentSigningAccountService {
  constructor(
    private readonly signing: DocumentSigningService,
    private readonly sessions: DocumentSigningSessionsService,
    private readonly signerAuth: DocumentSignerAuthService,
    private readonly paper: DocumentPaperService,
  ) {}

  async session(documentId: string, signer: AccountSigner, meta: SigningRequestMeta): Promise<DocumentSigningSession> {
    const { document, party, parties } = await this.sessions.resolveAccountParty(
      documentId,
      signer.userId,
      signer.kind,
    );

    return await this.sessions.getSession(
      document,
      party,
      parties,
      await this.signerAuth.accountConfirmationMode(signer.userId),
      meta,
    );
  }

  async content(documentId: string, signer: AccountSigner): Promise<{ number: string; pdf: Buffer }> {
    const { document } = await this.sessions.resolveAccountParty(documentId, signer.userId, signer.kind);

    return { number: document.number, pdf: await this.sessions.readContent(document) };
  }

  /** Emails a signing code to the account (accounts confirming without a local password). */
  async requestCode(
    documentId: string,
    signer: AccountSigner,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningCodeResponse> {
    const { document, party, parties } = await this.sessions.resolveAccountParty(
      documentId,
      signer.userId,
      signer.kind,
    );

    this.sessions.assertCanAct(document, party, parties);

    if ((await this.signerAuth.accountConfirmationMode(signer.userId)) !== 'email_code') {
      throw new BadRequestException('This account confirms signatures with its password');
    }

    const result = await this.signerAuth.requestCode(
      document,
      party,
      await this.signerAuth.accountEmail(signer.userId, party.email),
      meta,
    );

    return {
      message: 'A confirmation code was sent to your email address.',
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  async confirm(
    documentId: string,
    signer: AccountSigner,
    dto: ConfirmDocumentSigningDto,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningConfirmation> {
    const { document, party, parties } = await this.sessions.resolveAccountParty(
      documentId,
      signer.userId,
      signer.kind,
    );

    this.sessions.assertCanAct(document, party, parties);

    const issued = await this.signerAuth.confirmAccount(
      document,
      party,
      { userId: signer.userId, sid: signer.sid },
      dto,
      meta,
    );

    return {
      confirmationToken: issued.confirmationToken,
      expiresAt: issued.expiresAt.toISOString(),
      method: issued.method,
    };
  }

  async sign(
    documentId: string,
    signer: AccountSigner,
    dto: SignDocumentDto,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningResult> {
    const { document, party } = await this.sessions.resolveAccountParty(documentId, signer.userId, signer.kind);

    return await this.signing.recordSignature({
      document,
      party,
      method: DocumentSignatureMethod.ELECTRONIC,
      confirmationToken: dto.confirmationToken,
      actorUserId: signer.userId,
      fields: dto.fields ?? null,
      signatureImage: dto.signatureImage ? decodeSignatureImage(dto.signatureImage, 'signatureImage') : null,
      initialsImage: dto.initialsImage ? decodeSignatureImage(dto.initialsImage, 'initialsImage') : null,
      location: dto.location ?? null,
      timeZone: dto.timeZone,
      consent: dto.consent === true,
      meta,
    });
  }

  /** Accounts are authenticated: declining needs no extra confirmation. */
  async decline(
    documentId: string,
    signer: AccountSigner,
    dto: DeclineDocumentDto,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningResult> {
    const { document, party } = await this.sessions.resolveAccountParty(documentId, signer.userId, signer.kind);

    return await this.signing.decline({
      document,
      party,
      reason: dto.reason,
      requireConfirmation: false,
      actorUserId: signer.userId,
      meta,
    });
  }

  async paperUpload(
    documentId: string,
    signer: AccountSigner,
    files: PaperSignatureFiles | undefined,
    dto: PaperSignatureDto,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningResult> {
    const { document, party } = await this.sessions.resolveAccountParty(documentId, signer.userId, signer.kind);

    return await this.paper.signerUpload({ document, party, files, dto, actorUserId: signer.userId, meta });
  }
}
