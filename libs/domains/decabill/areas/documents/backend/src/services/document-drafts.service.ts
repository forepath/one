import {
  type AdminDocumentDetail,
  type DocumentBlock,
  DocumentBlockType,
  type DocumentDefinition,
  DocumentEventType,
  DocumentPartyKind,
  DocumentStatus,
} from '@decabill/documents-api';
import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { DOCUMENTS_SETTINGS } from '../constants/documents.settings';
import type { CreateAdminDocumentDto, PreviewAdminDocumentDto, UpdateAdminDocumentDto } from '../dto/document.dto';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentNumberSequencesRepository } from '../repositories/document-number-sequences.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentsRepository } from '../repositories/documents.repository';
import type { DocumentPartyInput } from '../types/document-parties.types';
import { documentSourceOf } from '../utils/admin-document.utils';
import { validateDocumentDefinition } from '../utils/document-definition.utils';
import { renderPartiesOf } from '../utils/document-sending.utils';
import { substituteVariables } from '../utils/document-tokens.utils';
import { partyRuleErrors } from '../utils/party-rules.utils';

import { DocumentBuildingBlockResolverService } from './document-building-block-resolver.service';
import { DocumentLinksService } from './document-links.service';
import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentPartyResolverService } from './document-party-resolver.service';
import { DocumentReadsService } from './document-reads.service';
import { DocumentSendService } from './document-send.service';
import { DocumentSourcesService } from './document-sources.service';
import { DocumentTemplatesService } from './document-templates.service';
import { DocumentTrailService } from './document-trail.service';
import { DocumentVariablesService } from './document-variables.service';
import { DocumentRenderService } from './rendering/document-render.service';

const BLANK_DEFINITION: DocumentDefinition = { roles: [], blocks: [] };
const DEFAULT_TITLE: Record<OutputLanguage, string> = { en: 'Document', de: 'Dokument' };

function invalid(message: string, errors: string[]): BadRequestException {
  return new BadRequestException({ message, errors });
}

/** Drafts, the only documents that people can change: blank, from a template or from an uploaded PDF. */
@Injectable()
export class DocumentDraftsService {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly events: DocumentEventsRepository,
    private readonly numbers: DocumentNumberSequencesRepository,
    private readonly links: DocumentLinksService,
    private readonly partyResolver: DocumentPartyResolverService,
    private readonly blocks: DocumentBuildingBlockResolverService,
    private readonly sources: DocumentSourcesService,
    private readonly templates: DocumentTemplatesService,
    private readonly render: DocumentRenderService,
    private readonly sender: DocumentSendService,
    private readonly variables: DocumentVariablesService,
    private readonly notifications: DocumentNotificationsService,
    private readonly reads: DocumentReadsService,
    private readonly trail: DocumentTrailService,
    @Inject(OUTPUT_LANGUAGE) private readonly outputLanguage: OutputLanguageApi,
  ) {}

  async create(dto: CreateAdminDocumentDto, adminUserId?: string): Promise<AdminDocumentDetail> {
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

    const { reminderFirstDays, reminderIntervalDays } = DOCUMENTS_SETTINGS.values;
    const created = await this.documents.inTransaction(async (manager) => {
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
          reminderFirstDays: dto.reminderFirstDays === undefined ? reminderFirstDays : dto.reminderFirstDays,
          reminderIntervalDays:
            dto.reminderIntervalDays === undefined ? reminderIntervalDays : dto.reminderIntervalDays,
          allowPaper: dto.allowPaper ?? DOCUMENTS_SETTINGS.values.allowPaper,
          sharedWithCustomer: dto.sharedWithCustomer ?? false,
          createdByUserId: adminUserId ?? null,
        },
        manager,
      );
      const parties = await this.parties.replaceForDraft(document.id, resolvedParties, manager);

      for (const link of dto.links ?? []) {
        await this.links.addLink(document.id, link.linkType, link.targetId, adminUserId, manager);
      }

      const customerUserId = await this.links.customerOf(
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

    await this.trail.record('document.create', `Created document ${created.number}`, created, adminUserId);
    this.notifications.created(created);
    this.trail.index(created);

    return await this.reads.describe(created);
  }

  async update(id: string, dto: UpdateAdminDocumentDto, adminUserId?: string): Promise<AdminDocumentDetail> {
    const updated = await this.documents.inTransaction(async (manager) => {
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
        customerUserId: await this.links.customerOf(parties, await this.links.listForDocument(id, manager), manager),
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

    await this.trail.record('document.update', `Updated document ${updated.number}`, updated, adminUserId);
    this.notifications.updated(updated);
    this.trail.index(updated);

    return await this.reads.describe(updated);
  }

  async delete(id: string, adminUserId?: string): Promise<void> {
    const document = await this.documents.getById(id);

    if (document.status !== DocumentStatus.DRAFT || !(await this.documents.deleteDraft(id))) {
      throw new BadRequestException('Only drafts can be deleted');
    }

    await this.trail.record('document.delete', `Deleted draft ${document.number}`, document, adminUserId);
    this.notifications.deleted(document);
    this.trail.removeFromIndex(document.id);
  }

  /**
   * PDF preview of a draft (variables filled where resolvable, unresolved ones stay visible as `{{name}}`); the
   * caller may pass unsaved editor state, validated like a save. Sent documents return their archived content PDF.
   */
  async preview(id: string, dto: PreviewAdminDocumentDto = {}): Promise<Buffer> {
    const document = await this.documents.getById(id);

    if (document.status !== DocumentStatus.DRAFT) {
      return (await this.reads.readContent(id)).buffer;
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

  /** Draft definition for the preview when not every send check passes (unresolvable blocks stay empty). */
  private async previewDefinition(
    draft: DocumentEntity,
    resolved: Awaited<ReturnType<DocumentBuildingBlockResolverService['resolve']>>,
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
}
