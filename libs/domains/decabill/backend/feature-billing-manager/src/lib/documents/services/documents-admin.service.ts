import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { getTenantIdOrDefault, normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { mapDocumentToSearchDocument } from '../../search/documents/documents-search-document.utils';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import {
  DocumentBlockType,
  DocumentEventType,
  DocumentLinkType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '../constants/document.constants';
import type {
  AdminDocumentDetailResponseDto,
  AdminDocumentListItemDto,
  CreateAdminDocumentDto,
  DocumentLinkInputDto,
  DocumentPartyResponseDto,
  PaginatedAdminDocumentsResponseDto,
  PreviewAdminDocumentDto,
  ReplaceDocumentPartyDto,
  UpdateAdminDocumentDto,
} from '../dto/document.dto';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentFieldsRepository } from '../repositories/document-fields.repository';
import { DocumentNumberSequencesRepository } from '../repositories/document-number-sequences.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentsRepository } from '../repositories/documents.repository';
import type { DocumentBlock, DocumentDefinition } from '../utils/document-definition.types';
import { validateDocumentDefinition } from '../utils/document-definition.validation';
import { substituteVariables } from '../utils/document-tokens.util';

import { DocumentLinksService } from './document-links.service';
import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentRenderService } from './document-render.service';
import {
  DocumentSendService,
  documentAllowPaperDefault,
  documentDefaultReminders,
  renderPartiesOf,
} from './document-send.service';
import { DocumentSigningService } from './document-signing.service';
import { DocumentSourcesService } from './document-sources.service';
import { DocumentTemplatesService } from './document-templates.service';
import { DocumentVariablesService } from './document-variables.service';
import { DocumentBuildingBlockResolver } from './documents-admin-blocks.service';
import {
  DocumentPartyResolver,
  activeParties,
  partyRuleErrors,
  type DocumentPartyInput,
} from './documents-admin-parties.service';

const BLANK_DEFINITION: DocumentDefinition = { roles: [], blocks: [] };
const DEFAULT_TITLE: Record<OutputLanguage, string> = { en: 'Document', de: 'Dokument' };
/** Party states that can still be replaced or reminded. */
const OPEN_PARTY_STATUSES: readonly DocumentPartyStatus[] = [
  DocumentPartyStatus.PENDING,
  DocumentPartyStatus.INVITED,
  DocumentPartyStatus.VIEWED,
];

export interface DocumentListQuery {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
  linkType?: DocumentLinkType;
  targetId?: string;
}

function iso(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

function invalid(message: string, errors: string[]): BadRequestException {
  return new BadRequestException({ message, errors });
}

/** Source of a definition: uploaded PDFs only, editor blocks only, or both. */
export function documentSourceOf(definition: DocumentDefinition): DocumentSource {
  const blocks = definition.blocks ?? [];
  const pdf = blocks.filter((block) => block.type === DocumentBlockType.PDF).length;

  if (!pdf) return DocumentSource.EDITOR;

  return blocks.some((block) => block.type !== DocumentBlockType.PDF && block.type !== DocumentBlockType.PAGE_BREAK)
    ? DocumentSource.MIXED
    : DocumentSource.UPLOAD;
}

export function mapDocumentParty(party: DocumentPartyEntity, definition: DocumentDefinition): DocumentPartyResponseDto {
  return {
    id: party.id,
    roleKey: party.roleKey ?? null,
    roleLabel: party.roleKey
      ? ((definition.roles ?? []).find((role) => role.key === party.roleKey)?.label ?? null)
      : null,
    kind: party.kind,
    action: party.action,
    userId: party.userId ?? null,
    name: party.name,
    email: party.email,
    company: party.company ?? null,
    addressLines: party.addressLines ?? null,
    signingOrder: party.signingOrder,
    status: party.status,
    invitedAt: iso(party.invitedAt),
    lastRemindedAt: iso(party.lastRemindedAt),
    viewedAt: iso(party.viewedAt),
    signedAt: iso(party.signedAt),
    declinedAt: iso(party.declinedAt),
    declineReason: party.declineReason ?? null,
    method: party.method ?? null,
    replacedByPartyId: party.replacedByPartyId ?? null,
  };
}

/**
 * Administration of documents: drafts (blank, from a template version, from an uploaded PDF), parties, links,
 * preview, send (delegated), void, party replacement and resend, downloads. Every read and write is tenant scoped;
 * drafts are the only mutable state.
 */
@Injectable()
export class DocumentsAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly fields: DocumentFieldsRepository,
    private readonly events: DocumentEventsRepository,
    private readonly numbers: DocumentNumberSequencesRepository,
    private readonly links: DocumentLinksService,
    private readonly partyResolver: DocumentPartyResolver,
    private readonly blocks: DocumentBuildingBlockResolver,
    private readonly sources: DocumentSourcesService,
    private readonly templates: DocumentTemplatesService,
    private readonly render: DocumentRenderService,
    private readonly sender: DocumentSendService,
    private readonly variables: DocumentVariablesService,
    private readonly signing: DocumentSigningService,
    private readonly notifications: DocumentNotificationsService,
    private readonly outputLanguage: BillingOutputLanguageService,
    private readonly auditLog: BillingAuditLogService,
    private readonly fileStorage: FileStorageService,
    @InjectRepository(DocumentSignatureEntity) private readonly signatures: Repository<DocumentSignatureEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
  ) {}

  // ---- Reads ----

  async list(query: DocumentListQuery): Promise<PaginatedAdminDocumentsResponseDto> {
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
        this.mapListItem(
          document,
          parties.filter((party) => party.documentId === document.id),
        ),
      ),
      total: page.total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async get(id: string): Promise<AdminDocumentDetailResponseDto> {
    return await this.mapDetail(await this.documents.findByIdOrThrow(id));
  }

  // ---- Drafts ----

  async create(dto: CreateAdminDocumentDto, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    if (dto.templateVersionId && dto.definition) {
      throw new BadRequestException('Pass either a template version or a definition');
    }

    const partyInputs = (dto.parties ?? []) as DocumentPartyInput[];
    const language = dto.language ?? (await this.languageFromParties(partyInputs));
    let title = dto.title?.trim();
    let definition: DocumentDefinition = dto.definition ?? BLANK_DEFINITION;
    let templateId: string | null = null;

    if (dto.templateVersionId) {
      const instance = await this.templates.instantiate(dto.templateVersionId, language);

      definition = instance.definition;
      templateId = instance.templateId;
      title = title || instance.title?.trim();
    }

    if (dto.sourceStoredFileId) {
      definition = this.withUploadedPdf(
        definition,
        dto.sourceStoredFileId,
        await this.sources.pageCount(dto.sourceStoredFileId),
      );
    }

    await this.assertDefinition(definition, language);

    const resolvedParties = await this.partyResolver.resolveAll(partyInputs, language);
    const partyErrors = partyRuleErrors(definition, resolvedParties as DocumentPartyEntity[]);

    if (partyErrors.length) throw invalid('Invalid parties', partyErrors);

    const reminders = documentDefaultReminders();
    const created = await this.dataSource.transaction(async (manager) => {
      const { number, numberScope } = await this.numbers.nextDocumentNumber(new Date().getUTCFullYear(), manager);
      const document = await this.documents.create(
        {
          number,
          numberScope,
          title: (title || DEFAULT_TITLE[language]).slice(0, 200),
          language,
          status: DocumentStatus.DRAFT,
          source: documentSourceOf(definition),
          templateId,
          templateVersionId: dto.templateVersionId ?? null,
          definition,
          message: dto.message?.trim() || null,
          expiresAt: this.parseExpiry(dto.expiresAt),
          reminderFirstDays: dto.reminderFirstDays === undefined ? reminders.first : dto.reminderFirstDays,
          reminderIntervalDays: dto.reminderIntervalDays === undefined ? reminders.interval : dto.reminderIntervalDays,
          allowPaper: dto.allowPaper ?? documentAllowPaperDefault(),
          sharedWithCustomer: dto.sharedWithCustomer ?? false,
          createdByUserId: adminUserId ?? null,
        },
        manager,
      );
      const parties = await this.parties.replaceForDraft(document.id, resolvedParties, manager);

      for (const link of dto.links ?? []) {
        await this.links.addLink(document.id, link.linkType, link.targetId, adminUserId, manager);
      }

      const customerUserId = await this.deriveCustomer(
        parties,
        await this.links.listForDocument(document.id, manager),
        manager,
      );
      const saved = customerUserId ? await this.documents.update(document.id, { customerUserId }, manager) : document;

      await this.events.append(
        {
          documentId: document.id,
          type: DocumentEventType.CREATED,
          actorUserId: adminUserId ?? null,
          details: { templateVersionId: dto.templateVersionId ?? null, source: saved.source },
        },
        manager,
      );

      return saved;
    });

    await this.audit('document.create', `Created document ${created.number}`, created, adminUserId);
    this.notifications.created(created);
    this.index(created);

    return await this.mapDetail(created);
  }

  async update(id: string, dto: UpdateAdminDocumentDto, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    const updated = await this.dataSource.transaction(async (manager) => {
      const document = await this.lockDraft(id, manager);
      const language = (dto.language ??
        normalizeOutputLanguage(document.language) ??
        this.outputLanguage.defaultLanguage()) as OutputLanguage;
      const definition = dto.definition ?? document.definition;

      if (dto.definition || dto.language) await this.assertDefinition(definition, language);

      let parties = await this.parties.listForDocument(id, manager);

      if (dto.parties) {
        const resolved = await this.partyResolver.resolveAll(dto.parties as DocumentPartyInput[], language);
        const errors = partyRuleErrors(definition, resolved as DocumentPartyEntity[]);

        if (errors.length) throw invalid('Invalid parties', errors);

        parties = await this.parties.replaceForDraft(id, resolved, manager);
      } else if (dto.definition) {
        const errors = partyRuleErrors(definition, parties);

        if (errors.length) throw invalid('Invalid parties', errors);
      }

      const changes: Partial<DocumentEntity> = {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.language !== undefined ? { language } : {}),
        ...(dto.definition !== undefined ? { definition, source: documentSourceOf(definition) } : {}),
        ...(dto.message !== undefined ? { message: dto.message?.trim() || null } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: this.parseExpiry(dto.expiresAt) } : {}),
        ...(dto.reminderFirstDays !== undefined ? { reminderFirstDays: dto.reminderFirstDays } : {}),
        ...(dto.reminderIntervalDays !== undefined ? { reminderIntervalDays: dto.reminderIntervalDays } : {}),
        ...(dto.allowPaper !== undefined ? { allowPaper: dto.allowPaper } : {}),
        ...(dto.sharedWithCustomer !== undefined ? { sharedWithCustomer: dto.sharedWithCustomer } : {}),
        customerUserId: await this.deriveCustomer(parties, await this.links.listForDocument(id, manager), manager),
      };
      const saved = await this.documents.update(id, changes, manager);

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.UPDATED,
          actorUserId: adminUserId ?? null,
          details: { fields: Object.keys(dto).filter((key) => (dto as Record<string, unknown>)[key] !== undefined) },
        },
        manager,
      );

      return saved;
    });

    await this.audit('document.update', `Updated document ${updated.number}`, updated, adminUserId);
    this.notifications.updated(updated);
    this.index(updated);

    return await this.mapDetail(updated);
  }

  async delete(id: string, adminUserId?: string): Promise<void> {
    const document = await this.documents.findByIdOrThrow(id);

    if (document.status !== DocumentStatus.DRAFT || !(await this.documents.deleteDraft(id))) {
      throw new BadRequestException('Only drafts can be deleted');
    }

    await this.audit('document.delete', `Deleted draft ${document.number}`, document, adminUserId);
    this.notifications.deleted(document);
    this.search?.scheduleDelete('documents', document.id);
  }

  /**
   * PDF preview of a draft (variables filled where resolvable, unresolved ones stay visible as `{{name}}`); the
   * caller may pass unsaved editor state, validated like a save. Sent documents return their archived content PDF.
   */
  async preview(id: string, dto: PreviewAdminDocumentDto = {}): Promise<Buffer> {
    const document = await this.documents.findByIdOrThrow(id);

    if (document.status !== DocumentStatus.DRAFT) {
      return (await this.readContent(id)).buffer;
    }

    const language = (dto.language ??
      normalizeOutputLanguage(document.language) ??
      this.outputLanguage.defaultLanguage()) as OutputLanguage;
    const draft: DocumentEntity = {
      ...document,
      language,
      title: dto.title?.trim() || document.title,
      definition: dto.definition ?? document.definition,
    };
    const resolved = await this.blocks.resolve(draft.definition, language);
    const errors = validateDocumentDefinition(draft.definition, resolved.markdownFor);

    if (errors.length) throw invalid('Invalid document definition', errors);

    const parties = await this.parties.listForDocument(id);
    const preparation = await this.sender.prepare(draft, { parties });
    // Preview renders even when sending is not possible yet: building blocks resolved, variables substituted.
    const definition = preparation.frozen ?? (await this.previewDefinition(draft, resolved, parties));
    const rendered = await this.render.renderContent({
      definition,
      language,
      title: draft.title,
      number: draft.number,
      parties: renderPartiesOf(definition, parties),
    });

    return rendered.pdf;
  }

  // ---- Lifecycle ----

  async send(id: string, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    return await this.mapDetail(await this.sender.send(id, adminUserId));
  }

  async void(id: string, reason: string, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    const voided = await this.dataSource.transaction(async (manager) => {
      const document = await this.documents.lockByIdOrThrow(id, manager);

      if (document.status !== DocumentStatus.IN_PROGRESS) {
        throw new BadRequestException('Only documents in progress can be voided');
      }

      const saved = await this.documents.update(
        id,
        { status: DocumentStatus.VOIDED, voidedAt: new Date(), voidReason: reason.trim(), nextReminderAt: null },
        manager,
      );

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.VOIDED,
          actorUserId: adminUserId ?? null,
          details: { reason: reason.trim() },
        },
        manager,
      );

      return saved;
    });

    await this.signing.invalidateAccess(id);
    await this.audit('document.void', `Voided document ${voided.number}`, voided, adminUserId, { reason });
    await this.notifications.voided(voided);
    this.index(voided);

    return await this.mapDetail(voided);
  }

  /** Replaces an unsigned signer of a document in progress (same role and signing order). */
  async replaceParty(
    id: string,
    partyId: string,
    dto: ReplaceDocumentPartyDto,
    adminUserId?: string,
  ): Promise<AdminDocumentDetailResponseDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      const document = await this.documents.lockByIdOrThrow(id, manager);

      if (document.status !== DocumentStatus.IN_PROGRESS) {
        throw new BadRequestException('Parties can only be replaced while the document is in progress');
      }

      const old = await this.parties.findOrThrow(id, partyId, manager);

      if (old.action !== DocumentPartyAction.SIGN || !OPEN_PARTY_STATUSES.includes(old.status)) {
        throw new BadRequestException('Only signers who have not signed or declined can be replaced');
      }

      const resolved = await this.partyResolver.resolve(
        { ...dto, action: DocumentPartyAction.SIGN, roleKey: old.roleKey, signingOrder: old.signingOrder },
        this.sender.languageOf(document),
      );
      const replacement = await this.parties.create(
        { ...resolved, documentId: id, status: DocumentPartyStatus.PENDING },
        manager,
      );

      await this.parties.update(
        old.id,
        { status: DocumentPartyStatus.REPLACED, replacedByPartyId: replacement.id },
        manager,
      );

      const parties = await this.parties.listForDocument(id, manager);
      const customerUserId = await this.deriveCustomer(parties, await this.links.listForDocument(id, manager), manager);
      const saved = await this.documents.update(id, { customerUserId }, manager);

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.PARTY_REPLACED,
          partyId: old.id,
          actorUserId: adminUserId ?? null,
          details: { newPartyId: replacement.id, roleKey: old.roleKey, reason: dto.reason?.trim() || null },
        },
        manager,
      );

      return { document: saved, oldPartyId: old.id, newPartyId: replacement.id };
    });

    await this.signing.invalidatePartyAccess(result.oldPartyId);
    // Invites the new party when its tier is active (later tiers stay pending).
    await this.signing.reinviteParty(id, result.newPartyId);
    await this.audit(
      'document.party_replace',
      `Replaced a party of ${result.document.number}`,
      result.document,
      adminUserId,
      {
        oldPartyId: result.oldPartyId,
        newPartyId: result.newPartyId,
      },
    );
    this.notifications.updated(result.document);
    this.index(result.document);

    return await this.mapDetail(result.document);
  }

  async resendInvitation(id: string, partyId: string, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    const document = await this.documents.findByIdOrThrow(id);
    const party = await this.parties.findOrThrow(id, partyId);

    if (document.status !== DocumentStatus.IN_PROGRESS) {
      throw new BadRequestException('Invitations can only be sent while the document is in progress');
    }

    if (
      party.action !== DocumentPartyAction.SIGN ||
      (party.status !== DocumentPartyStatus.INVITED && party.status !== DocumentPartyStatus.VIEWED)
    ) {
      throw new BadRequestException('Only invited signers who have not signed can be invited again');
    }

    await this.signing.reinviteParty(id, partyId);
    await this.audit('document.resend', `Sent the invitation of ${document.number} again`, document, adminUserId, {
      partyId,
    });

    return await this.mapDetail(await this.documents.findByIdOrThrow(id));
  }

  // ---- Links ----

  async addLink(id: string, dto: DocumentLinkInputDto, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    const document = await this.dataSource.transaction(async (manager) => {
      const locked = await this.documents.lockByIdOrThrow(id, manager);

      await this.links.addLink(id, dto.linkType, dto.targetId, adminUserId, manager);

      return await this.refreshCustomer(locked, manager);
    });

    await this.audit('document.link', `Linked ${document.number} to ${dto.linkType}`, document, adminUserId, {
      linkType: dto.linkType,
      targetId: dto.targetId,
    });
    this.notifications.updated(document);
    this.index(document);

    return await this.mapDetail(document);
  }

  async removeLink(id: string, linkId: string, adminUserId?: string): Promise<AdminDocumentDetailResponseDto> {
    const { document, link } = await this.dataSource.transaction(async (manager) => {
      const locked = await this.documents.lockByIdOrThrow(id, manager);
      const removed = await this.links.removeLink(id, linkId, manager);

      return { document: await this.refreshCustomer(locked, manager), link: removed };
    });

    await this.audit('document.unlink', `Removed a link of ${document.number}`, document, adminUserId, {
      linkType: link.linkType,
      targetId: link.targetId,
    });
    this.notifications.updated(document);
    this.index(document);

    return await this.mapDetail(document);
  }

  // ---- Files ----

  async readContent(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.documents.findByIdOrThrow(id);

    if (!document.contentStorageKey) throw new NotFoundException('The document has not been sent yet');

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.contentStorageKey),
      filename: `${document.number}-content.pdf`,
    };
  }

  async readFinal(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const document = await this.documents.findByIdOrThrow(id);

    if (document.status !== DocumentStatus.COMPLETED || !document.finalStorageKey) {
      throw new NotFoundException('The document is not completed');
    }

    return {
      buffer: await this.fileStorage.readFile(FileStorageScope.documentsSigned, document.finalStorageKey),
      filename: `${document.number}-signed.pdf`,
    };
  }

  // ---- Helpers ----

  private async lockDraft(id: string, manager: EntityManager): Promise<DocumentEntity> {
    const document = await this.documents.lockByIdOrThrow(id, manager);

    if (document.status !== DocumentStatus.DRAFT) {
      throw new BadRequestException('Only drafts can be changed');
    }

    return document;
  }

  /** Validates a definition (400 with the error list): structure, building block fields, uploaded PDFs. */
  private async assertDefinition(definition: DocumentDefinition, language: OutputLanguage): Promise<void> {
    const resolved = await this.blocks.resolve(definition, language);
    const errors = validateDocumentDefinition(definition, resolved.markdownFor);

    if (!errors.length) {
      errors.push(
        ...(await this.sources.validateSources(
          definition.blocks.flatMap((block) =>
            block.type === DocumentBlockType.PDF
              ? [{ blockId: block.id, storedFileId: block.storedFileId, pageCount: block.pageCount }]
              : [],
          ),
        )),
      );
    }

    if (errors.length) throw invalid('Invalid document definition', errors);
  }

  private withUploadedPdf(definition: DocumentDefinition, storedFileId: string, pageCount: number): DocumentDefinition {
    const ids = new Set((definition.blocks ?? []).map((block) => block.id));
    let index = 1;

    while (ids.has(`pdf_${index}`)) index += 1;

    return {
      roles: definition.roles ?? [],
      blocks: [
        ...(definition.blocks ?? []),
        { id: `pdf_${index}`, type: DocumentBlockType.PDF, storedFileId, pageCount, fields: [] },
      ],
    };
  }

  /** Default language: first customer / employee party's profile language, else the tenant default. */
  private async languageFromParties(parties: DocumentPartyInput[]): Promise<OutputLanguage> {
    const first = parties.find(
      (party) =>
        party.userId && (party.kind === DocumentPartyKind.CUSTOMER || party.kind === DocumentPartyKind.EMPLOYEE),
    );

    if (!first) return this.outputLanguage.defaultLanguage();

    return first.kind === DocumentPartyKind.CUSTOMER
      ? await this.outputLanguage.forCustomer(first.userId)
      : await this.outputLanguage.forEmployee(first.userId);
  }

  private parseExpiry(value: string | null | undefined): Date | null {
    if (!value) return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid expiry date');

    if (date.getTime() <= Date.now()) throw new BadRequestException('The expiry date must lie in the future');

    return date;
  }

  /** Customer of a document: a customer party, else the customer of a linked object. */
  private async deriveCustomer(
    parties: Array<Partial<DocumentPartyEntity>>,
    links: DocumentLinkEntity[],
    manager?: EntityManager,
  ): Promise<string | null> {
    const party = parties.find(
      (candidate) =>
        candidate.kind === DocumentPartyKind.CUSTOMER &&
        candidate.userId &&
        candidate.status !== DocumentPartyStatus.REPLACED,
    );

    return party?.userId ?? (await this.links.customerUserIdFromLinks(links, manager));
  }

  private async refreshCustomer(document: DocumentEntity, manager: EntityManager): Promise<DocumentEntity> {
    const customerUserId = await this.deriveCustomer(
      await this.parties.listForDocument(document.id, manager),
      await this.links.listForDocument(document.id, manager),
      manager,
    );

    return customerUserId === (document.customerUserId ?? null)
      ? await this.documents.findByIdOrThrow(document.id, manager)
      : await this.documents.update(document.id, { customerUserId }, manager);
  }

  /** Draft definition for the preview when not every send check passes (unresolvable blocks stay empty). */
  private async previewDefinition(
    draft: DocumentEntity,
    resolved: Awaited<ReturnType<DocumentBuildingBlockResolver['resolve']>>,
    parties: DocumentPartyEntity[],
  ): Promise<DocumentDefinition> {
    const values = await this.variables.resolve(draft, { parties });

    return {
      roles: draft.definition.roles ?? [],
      blocks: (draft.definition.blocks ?? []).map((block): DocumentBlock => {
        if (block.type === DocumentBlockType.TEXT)
          return { ...block, markdown: substituteVariables(block.markdown, values) };

        if (block.type === DocumentBlockType.BUILDING_BLOCK) {
          const version = resolved.versionFor(block);

          return {
            ...block,
            versionId: version?.versionId,
            version: version?.version,
            markdown: substituteVariables(resolved.markdownFor(block) ?? '', values),
          };
        }

        return block;
      }),
    };
  }

  private index(document: DocumentEntity): void {
    this.search?.scheduleUpsert('documents', mapDocumentToSearchDocument(document));
  }

  private async audit(
    process: string,
    message: string,
    document: DocumentEntity,
    adminUserId?: string,
    context: Record<string, unknown> = {},
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: 'info',
      message,
      userId: document.customerUserId ?? undefined,
      context: {
        ...context,
        adminUserId,
        documentId: document.id,
        number: document.number,
        tenantId: getTenantIdOrDefault(),
      },
    });
  }

  private mapListItem(document: DocumentEntity, parties: DocumentPartyEntity[]): AdminDocumentListItemDto {
    const active = activeParties(parties);
    const signers = active.filter((party) => party.action === DocumentPartyAction.SIGN);

    return {
      id: document.id,
      number: document.number,
      title: document.title,
      language: this.sender.languageOf(document),
      status: document.status,
      source: document.source,
      templateId: document.templateId ?? null,
      templateVersionId: document.templateVersionId ?? null,
      customerUserId: document.customerUserId ?? null,
      partyCounts: {
        signers: signers.length,
        signed: signers.filter((party) => party.status === DocumentPartyStatus.SIGNED).length,
        cc: active.length - signers.length,
      },
      sentAt: iso(document.sentAt),
      expiresAt: iso(document.expiresAt),
      completedAt: iso(document.completedAt),
      declinedAt: iso(document.declinedAt),
      voidedAt: iso(document.voidedAt),
      expiredAt: iso(document.expiredAt),
      createdAt: iso(document.createdAt) as string,
      updatedAt: iso(document.updatedAt) as string,
    };
  }

  private async mapDetail(document: DocumentEntity): Promise<AdminDocumentDetailResponseDto> {
    const [parties, links, fields, events, signatures] = await Promise.all([
      this.parties.listForDocument(document.id),
      this.links.listForDocument(document.id),
      this.fields.listForDocument(document.id),
      this.events.listForDocument(document.id),
      this.signatures.find({
        where: { documentId: document.id, tenantId: getTenantIdOrDefault() },
        order: { signedAt: 'ASC' },
      }),
    ]);
    const described = await this.links.describeLinks(links);
    const definition = document.frozenDefinition ?? document.definition;
    let sendProblems: string[] = [];
    let buildingBlocks: AdminDocumentDetailResponseDto['buildingBlocks'] = [];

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

    return {
      ...this.mapListItem(document, parties),
      definition: document.definition,
      frozenDefinition: document.frozenDefinition ?? null,
      message: document.message ?? null,
      reminderFirstDays: document.reminderFirstDays ?? null,
      reminderIntervalDays: document.reminderIntervalDays ?? null,
      nextReminderAt: iso(document.nextReminderAt),
      allowPaper: document.allowPaper,
      sharedWithCustomer: document.sharedWithCustomer,
      contentSha256: document.contentSha256 ?? null,
      contentPageCount: document.contentPageCount ?? null,
      hasContent: Boolean(document.contentStorageKey),
      hasFinal: document.status === DocumentStatus.COMPLETED && Boolean(document.finalStorageKey),
      finalSha256: document.finalSha256 ?? null,
      voidReason: document.voidReason ?? null,
      deliveredAt: iso(document.deliveredAt),
      deliveredVia: document.deliveredVia ?? null,
      createdByUserId: document.createdByUserId ?? null,
      parties: parties.map((party) => mapDocumentParty(party, definition)),
      fields: fields.map((field) => ({
        id: field.id,
        fieldKey: field.fieldKey,
        type: field.type,
        roleKey: field.roleKey,
        required: field.required,
        blockId: field.blockId,
        areas: field.areas,
        filled: Boolean(field.filledAt),
      })),
      links: described.map((link) => ({
        id: link.id,
        linkType: link.linkType,
        targetId: link.targetId,
        label: link.label,
        createdAt: iso(link.createdAt) as string,
      })),
      events: events.map((event) => ({
        id: event.id,
        type: event.type,
        partyId: event.partyId ?? null,
        actorUserId: event.actorUserId ?? null,
        details: event.details ?? null,
        createdAt: iso(event.createdAt) as string,
      })),
      signatures: signatures.map((signature) => ({
        id: signature.id,
        partyId: signature.partyId,
        signerName: signature.signerName,
        method: signature.method,
        authMethod: signature.authMethod,
        keyFingerprint: signature.keyFingerprint,
        signedAt: iso(signature.signedAt) as string,
      })),
      sendProblems,
      buildingBlocks,
    };
  }
}
