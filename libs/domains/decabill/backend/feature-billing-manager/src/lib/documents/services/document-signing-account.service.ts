import { BadRequestException, Injectable } from '@nestjs/common';

import { DocumentPartyKind, DocumentSignatureMethod } from '../constants/document.constants';
import type {
  ConfirmDocumentSigningDto,
  DeclineDocumentDto,
  DocumentSigningCodeResponseDto,
  DocumentSigningConfirmationResponseDto,
  DocumentSigningResultDto,
  DocumentSigningSessionDto,
  PaperSignatureDto,
  PaperSignatureFiles,
  SignDocumentDto,
} from '../dto/document-signing.dto';

import { DocumentPaperService } from './document-paper.service';
import { DocumentSignerAuthService, type SigningRequestMeta } from './document-signer-auth.service';
import { DocumentSigningService } from './document-signing.service';
import { decodeSignatureImage } from './document-signing.utils';

/** Account signer: customers sign their customer parties, employees (admins / managers) their employee parties. */
export interface AccountSigner {
  userId: string;
  /** Refresh session id of the access token (SAML step-up). */
  sid?: string;
  kind: DocumentPartyKind.CUSTOMER | DocumentPartyKind.EMPLOYEE;
}

/** Signing flows of account signers (`/documents/:id/signing...`, `/admin/billing/documents/:id/signing...`). */
@Injectable()
export class DocumentSigningAccountService {
  constructor(
    private readonly signing: DocumentSigningService,
    private readonly signerAuth: DocumentSignerAuthService,
    private readonly paper: DocumentPaperService,
  ) {}

  async session(
    documentId: string,
    signer: AccountSigner,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningSessionDto> {
    const { document, party, parties } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

    return await this.signing.getSession(
      document,
      party,
      parties,
      await this.signerAuth.accountConfirmationMode(signer.userId),
      meta,
    );
  }

  async content(documentId: string, signer: AccountSigner): Promise<{ number: string; pdf: Buffer }> {
    const { document } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

    return { number: document.number, pdf: await this.signing.readContent(document) };
  }

  /** Emails a signing code to the account (accounts confirming without a local password). */
  async requestCode(
    documentId: string,
    signer: AccountSigner,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningCodeResponseDto> {
    const { document, party, parties } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

    this.signing.assertCanAct(document, party, parties);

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
  ): Promise<DocumentSigningConfirmationResponseDto> {
    const { document, party, parties } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

    this.signing.assertCanAct(document, party, parties);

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
  ): Promise<DocumentSigningResultDto> {
    const { document, party } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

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
  ): Promise<DocumentSigningResultDto> {
    const { document, party } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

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
  ): Promise<DocumentSigningResultDto> {
    const { document, party } = await this.signing.resolveAccountParty(documentId, signer.userId, signer.kind);

    return await this.paper.signerUpload({ document, party, files, dto, actorUserId: signer.userId, meta });
  }
}
