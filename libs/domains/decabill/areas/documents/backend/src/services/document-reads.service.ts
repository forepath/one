import {
  type AdminDocumentDetail,
  DocumentBlockType,
  DocumentStatus,
  type PaginatedAdminDocumentsResponse,
} from '@decabill/documents-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentFieldsRepository } from '../repositories/document-fields.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentSignaturesRepository } from '../repositories/document-signatures.repository';
import { DocumentsRepository } from '../repositories/documents.repository';
import type { DocumentListQuery } from '../types/admin-documents.types';
import { mapAdminDocument, mapAdminDocumentListItem } from '../utils/admin-document.utils';

import { DocumentLinksService } from './document-links.service';
import { DocumentSendService } from './document-send.service';

/** Documents for the administration: list, detail page and files. */
@Injectable()
export class DocumentReadsService {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly fields: DocumentFieldsRepository,
    private readonly events: DocumentEventsRepository,
    private readonly signatures: DocumentSignaturesRepository,
    private readonly links: DocumentLinksService,
    private readonly sender: DocumentSendService,
    private readonly fileStorage: FileStorageService,
  ) {}

  async list(query: DocumentListQuery): Promise<PaginatedAdminDocumentsResponse> {
    let ids: string[] | undefined;

    if (query.linkType || query.targetId) {
      if (!query.linkType || !query.targetId || !this.links.isLinkType(query.linkType)) {
        throw new BadRequestException('linkType and targetId are required together');
      }

      ids = await this.links.documentIdsForTarget(query.linkType, query.targetId);
    }

    const page = await this.documents.listForAdmin({
      limit: query.limit,
      offset: query.offset,
      status: query.status,
      search: query.search,
      ids,
    });
    const parties = await this.parties.listForDocuments(page.items.map((document) => document.id));

    return {
      items: page.items.map((document) =>
        mapAdminDocumentListItem(
          document,
          parties.filter((party) => party.documentId === document.id),
          this.sender.languageOf(document),
        ),
      ),
      total: page.total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async get(id: string): Promise<AdminDocumentDetail> {
    return await this.describe(await this.documents.getById(id));
  }

  async readContent(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.documents.getById(id);

    if (!document.contentStorageKey) throw new NotFoundException('The document has not been sent yet');

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.contentStorageKey),
      filename: `${document.number}-content.pdf`,
    };
  }

  async readFinal(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.documents.getById(id);

    if (document.status !== DocumentStatus.COMPLETED || !document.finalStorageKey) {
      throw new NotFoundException('The document is not completed');
    }

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.finalStorageKey),
      filename: `${document.number}-signed.pdf`,
    };
  }

  /** The document with everything its page shows. */
  async describe(document: DocumentEntity): Promise<AdminDocumentDetail> {
    const [parties, links, fields, events, signatures] = await Promise.all([
      this.parties.listForDocument(document.id),
      this.links.listForDocument(document.id),
      this.fields.listForDocument(document.id),
      this.events.listForDocument(document.id),
      this.signatures.listForDocument(document.id),
    ]);
    const described = await this.links.describeLinks(links);
    const definition = document.frozenDefinition ?? document.definition;
    let sendProblems: string[] = [];
    let buildingBlocks: AdminDocumentDetail['buildingBlocks'] = [];

    if (document.status === DocumentStatus.DRAFT) {
      const preparation = await this.sender.prepare(document, { parties, links });

      sendProblems = preparation.problems;
      buildingBlocks = preparation.buildingBlocks;
    } else {
      buildingBlocks = definition.blocks.flatMap((block) =>
        block.type === DocumentBlockType.BUILDING_BLOCK
          ? [{ blockId: block.id, buildingBlockId: block.buildingBlockId, version: block.version ?? null }]
          : [],
      );
    }

    return mapAdminDocument(document, {
      language: this.sender.languageOf(document),
      parties,
      links: described,
      fields,
      events,
      signatures,
      sendProblems,
      buildingBlocks,
    });
  }
}
