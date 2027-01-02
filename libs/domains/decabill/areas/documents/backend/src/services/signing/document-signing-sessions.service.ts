import {
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  type DocumentSigningConfirmationMode,
  type DocumentSigningSession,
  DocumentStatus,
} from '@decabill/documents-api';
import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { CUSTOMERS, type CustomersApi, EMPLOYEES, type EmployeesApi } from '@decabill/profiles-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  DOCUMENT_SIGNING_CONSENT_TEXT_SETTING,
  DOCUMENT_SIGNING_NOT_ACTIONABLE_MESSAGE,
} from '../../constants/document-signing.constants';
import { DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { DocumentPartySigningRepository } from '../../repositories/document-party-signing.repository';
import type { SigningRequestMeta } from '../../types/document-signatures.types';
import { canPartyAct, consentVersion, signingParties } from '../../utils/document-signing.utils';
import { DocumentNotificationsService } from '../document-notifications.service';

const DOCUMENT_NOT_FOUND_MESSAGE = 'Document not found';

/** What a signer sees: the document, the own party, its fields and whether it is their turn. */
@Injectable()
export class DocumentSigningSessionsService {
  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly notifications: DocumentNotificationsService,
    private readonly fileStorage: FileStorageService,
    @Inject(OUTPUT_LANGUAGE) private readonly outputLanguage: OutputLanguageApi,
    @Inject(CUSTOMERS) private readonly customerProfiles: CustomersApi,
    @Inject(EMPLOYEES) private readonly employeeProfiles: EmployeesApi,
  ) {}

  /**
   * The party of an account on a sent document (customers: kind customer, employees: kind employee). A user holding
   * several parties gets the one that can act now. 404 when there is none.
   */
  async resolveAccountParty(
    documentId: string,
    userId: string,
    kind: Exclude<DocumentPartyKind, typeof DocumentPartyKind.EXTERNAL>,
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
  ): Promise<DocumentSigningSession> {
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

  /** Consent text of the tenant (`DOCUMENT_SIGNING_CONSENT_TEXT`, per language), else the built-in text. */
  consentText(language: OutputLanguage): string {
    return (
      this.outputLanguage.localizedSetting(DOCUMENT_SIGNING_CONSENT_TEXT_SETTING, language) ||
      DOCUMENT_TEXTS.translate(language, 'documentSigning.consent.default')
    );
  }

  languageOf(document: DocumentEntity): OutputLanguage {
    return normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage();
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
}
