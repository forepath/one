import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { normalizeOutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '../constants/document.constants';
import type {
  CustomerDocumentDetailResponseDto,
  CustomerDocumentListItemDto,
  CustomerDocumentOwnPartyDto,
  PaginatedCustomerDocumentsResponseDto,
} from '../dto/document.dto';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentsRepository } from '../repositories/documents.repository';

import { activeParties } from './documents-admin-parties.service';

const NOT_FOUND = 'Document not found';

function iso(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

/**
 * Documents of a customer account: documents where the customer is an invited signer, a copy recipient of a completed
 * document, or that are shared with the customer they belong to. Anything else answers 404 (no existence leak).
 */
@Injectable()
export class DocumentsCustomerService {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly fileStorage: FileStorageService,
    @Inject(OUTPUT_LANGUAGE) private readonly outputLanguage: OutputLanguageApi,
  ) {}

  async list(
    userId: string,
    params: { limit: number; offset: number; status?: DocumentStatus; search?: string },
  ): Promise<PaginatedCustomerDocumentsResponseDto> {
    const page = await this.documents.listForCustomer(userId, params);
    const parties = await this.parties.listForDocuments(page.items.map((document) => document.id));

    return {
      items: page.items.map((document) =>
        this.mapListItem(
          document,
          parties.filter((party) => party.documentId === document.id),
          userId,
        ),
      ),
      total: page.total,
      limit: params.limit,
      offset: params.offset,
    };
  }

  async get(userId: string, id: string): Promise<CustomerDocumentDetailResponseDto> {
    const document = await this.visibleOrThrow(userId, id);
    const parties = await this.parties.listForDocument(id);
    const definition = document.frozenDefinition ?? document.definition;
    const labels = new Map((definition.roles ?? []).map((role) => [role.key, role.label]));

    return {
      ...this.mapListItem(document, parties, userId),
      message: document.message ?? null,
      allowPaper: document.allowPaper,
      contentPageCount: document.contentPageCount ?? null,
      hasContent: Boolean(document.contentStorageKey),
      // Names and states of the other parties of the contract; no email addresses.
      parties: activeParties(parties).map((party) => ({
        id: party.id,
        roleKey: party.roleKey ?? null,
        roleLabel: party.roleKey ? (labels.get(party.roleKey) ?? null) : null,
        kind: party.kind,
        action: party.action,
        name: party.name,
        company: party.company ?? null,
        status: party.status,
        signedAt: iso(party.signedAt),
      })),
    };
  }

  async readContent(userId: string, id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.visibleOrThrow(userId, id);

    if (!document.contentStorageKey) throw new NotFoundException(NOT_FOUND);

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.contentStorageKey),
      filename: `${document.number}.pdf`,
    };
  }

  async readFinal(userId: string, id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.visibleOrThrow(userId, id);

    if (document.status !== DocumentStatus.COMPLETED || !document.finalStorageKey) {
      throw new NotFoundException(NOT_FOUND);
    }

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.finalStorageKey),
      filename: `${document.number}-signed.pdf`,
    };
  }

  private async visibleOrThrow(userId: string, id: string): Promise<DocumentEntity> {
    const document = await this.documents.findVisibleToCustomer(userId, id);

    if (!document) throw new NotFoundException(NOT_FOUND);

    return document;
  }

  private ownParty(parties: DocumentPartyEntity[], userId: string): CustomerDocumentOwnPartyDto | null {
    const own = activeParties(parties)
      .filter((party) => party.userId === userId && party.kind === DocumentPartyKind.CUSTOMER)
      .sort((a, b) => Number(a.action === DocumentPartyAction.CC) - Number(b.action === DocumentPartyAction.CC))[0];

    if (!own) return null;

    return {
      id: own.id,
      roleKey: own.roleKey ?? null,
      action: own.action,
      status: own.status,
      canSign: false,
    };
  }

  private mapListItem(
    document: DocumentEntity,
    parties: DocumentPartyEntity[],
    userId: string,
  ): CustomerDocumentListItemDto {
    const myParty = this.ownParty(parties, userId);

    if (myParty) {
      myParty.canSign =
        document.status === DocumentStatus.IN_PROGRESS &&
        myParty.action === DocumentPartyAction.SIGN &&
        (myParty.status === DocumentPartyStatus.INVITED || myParty.status === DocumentPartyStatus.VIEWED);
    }

    return {
      id: document.id,
      number: document.number,
      title: document.title,
      language: normalizeOutputLanguage(document.language) ?? this.outputLanguage.defaultLanguage(),
      status: document.status,
      sentAt: iso(document.sentAt),
      expiresAt: iso(document.expiresAt),
      completedAt: iso(document.completedAt),
      hasFinal: document.status === DocumentStatus.COMPLETED && Boolean(document.finalStorageKey),
      myParty,
    };
  }
}
