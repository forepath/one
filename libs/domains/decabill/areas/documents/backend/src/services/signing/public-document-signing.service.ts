import {
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSignatureMethod,
  type DocumentSigningCodeResponse,
  type DocumentSigningConfirmation,
  type DocumentSigningResult,
  type DocumentSigningSession,
  DocumentStatus,
} from '@decabill/documents-api';
import { Injectable, NotFoundException } from '@nestjs/common';

import {
  DOCUMENT_SIGNING_LINK_INVALID_MESSAGE,
  DOCUMENT_SIGNING_TOKEN_PATTERN,
} from '../../constants/document-signing.constants';
import type {
  DeclineDocumentDto,
  PaperSignatureDto,
  PaperSignatureFiles,
  SignDocumentDto,
} from '../../dto/document-signing.dto';
import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { DocumentPartySigningRepository } from '../../repositories/document-party-signing.repository';
import type { SigningRequestMeta } from '../../types/document-signatures.types';
import { decodeSignatureImage, hashSigningToken } from '../../utils/document-signing.utils';

import { DocumentPaperService } from './document-paper.service';
import { DocumentSignerAuthService } from './document-signer-auth.service';
import { DocumentSigningSessionsService } from './document-signing-sessions.service';
import { DocumentSigningService } from './document-signing.service';

/** Document states in which a signing link still opens (terminal ones answer like unknown links). */
const LINK_OPEN_STATUSES: readonly DocumentStatus[] = [
  DocumentStatus.IN_PROGRESS,
  DocumentStatus.COMPLETING,
  DocumentStatus.COMPLETED,
];
const LINK_CLOSED_PARTY_STATUSES: readonly DocumentPartyStatus[] = [
  DocumentPartyStatus.PENDING,
  DocumentPartyStatus.DECLINED,
  DocumentPartyStatus.REPLACED,
];

interface ResolvedLink {
  document: DocumentEntity;
  party: DocumentPartyEntity;
  parties: DocumentPartyEntity[];
}

/**
 * External signers (no account): everything is reached through the emailed link token (stored as SHA-256 only).
 * Unknown, expired, replaced and voided / declined / expired-document links all answer the same 404; acting requires
 * the emailed code (confirmation token) as well.
 */
@Injectable()
export class PublicDocumentSigningService {
  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly signing: DocumentSigningService,
    private readonly sessions: DocumentSigningSessionsService,
    private readonly signerAuth: DocumentSignerAuthService,
    private readonly paper: DocumentPaperService,
  ) {}

  async session(token: string, meta: SigningRequestMeta): Promise<DocumentSigningSession> {
    const { document, party, parties } = await this.resolve(token);

    return await this.sessions.getSession(document, party, parties, 'email_code', meta);
  }

  async content(token: string): Promise<{ number: string; pdf: Buffer }> {
    const { document } = await this.resolve(token);

    return { number: document.number, pdf: await this.sessions.readContent(document) };
  }

  async requestCode(token: string, meta: SigningRequestMeta): Promise<DocumentSigningCodeResponse> {
    const { document, party, parties } = await this.resolve(token);

    this.sessions.assertCanAct(document, party, parties);
    await this.signerAuth.requestCode(document, party, party.email, meta);

    return { message: 'A confirmation code was sent to your email address.' };
  }

  async verifyCode(token: string, code: string, meta: SigningRequestMeta): Promise<DocumentSigningConfirmation> {
    const { document, party, parties } = await this.resolve(token);

    this.sessions.assertCanAct(document, party, parties);

    const issued = await this.signerAuth.verifyCode(document, party, code, meta);

    return {
      confirmationToken: issued.confirmationToken,
      expiresAt: issued.expiresAt.toISOString(),
      method: issued.method,
    };
  }

  async sign(token: string, dto: SignDocumentDto, meta: SigningRequestMeta): Promise<DocumentSigningResult> {
    const { document, party } = await this.resolve(token);

    return await this.signing.recordSignature({
      document,
      party,
      method: DocumentSignatureMethod.ELECTRONIC,
      confirmationToken: dto.confirmationToken,
      fields: dto.fields ?? null,
      signatureImage: dto.signatureImage ? decodeSignatureImage(dto.signatureImage, 'signatureImage') : null,
      initialsImage: dto.initialsImage ? decodeSignatureImage(dto.initialsImage, 'initialsImage') : null,
      location: dto.location ?? null,
      timeZone: dto.timeZone,
      consent: dto.consent === true,
      meta,
    });
  }

  /** A forwarded link must not be enough to decline: external signers confirm with their code first. */
  async decline(token: string, dto: DeclineDocumentDto, meta: SigningRequestMeta): Promise<DocumentSigningResult> {
    const { document, party } = await this.resolve(token);

    return await this.signing.decline({
      document,
      party,
      reason: dto.reason,
      confirmationToken: dto.confirmationToken ?? null,
      requireConfirmation: true,
      meta,
    });
  }

  async paperUpload(
    token: string,
    files: PaperSignatureFiles | undefined,
    dto: PaperSignatureDto,
    meta: SigningRequestMeta,
  ): Promise<DocumentSigningResult> {
    const { document, party } = await this.resolve(token);

    return await this.paper.signerUpload({ document, party, files, dto, meta });
  }

  /** Link token -> party and document; every miss answers the same 404. */
  private async resolve(token: string): Promise<ResolvedLink> {
    const invalid = (): NotFoundException => new NotFoundException(DOCUMENT_SIGNING_LINK_INVALID_MESSAGE);

    if (typeof token !== 'string' || !DOCUMENT_SIGNING_TOKEN_PATTERN.test(token)) {
      throw invalid();
    }

    const party = await this.repository.findPartyByTokenHash(hashSigningToken(token));

    if (
      !party ||
      party.kind !== DocumentPartyKind.EXTERNAL ||
      !party.accessTokenExpiresAt ||
      party.accessTokenExpiresAt.getTime() <= Date.now() ||
      LINK_CLOSED_PARTY_STATUSES.includes(party.status)
    ) {
      throw invalid();
    }

    const document = await this.repository.findDocument(party.documentId);

    if (!document || !LINK_OPEN_STATUSES.includes(document.status)) {
      throw invalid();
    }

    return { document, party, parties: await this.repository.listParties(document.id) };
  }
}
