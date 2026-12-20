import { getTenantIdOrDefault, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { mapDocumentTemplateToSearchDocument } from '../../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import { DocumentBlockType } from '../constants/document.constants';
import type {
  CreateDocumentTemplateDto,
  DocumentTemplateListItemDto,
  DocumentTemplateResponseDto,
  DocumentTemplateVersionResponseDto,
  PaginatedDocumentTemplatesResponseDto,
  UpdateDocumentTemplateDto,
} from '../dto/document-template.dto';
import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type {
  DocumentTemplateVersionEntity,
  TemplateVersionArtifact,
} from '../entities/document-template-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentBuildingBlocksRepository } from '../repositories/document-building-blocks.repository';
import { DocumentNumberSequencesRepository } from '../repositories/document-number-sequences.repository';
import { DocumentTemplatesRepository } from '../repositories/document-templates.repository';
import type { DocumentBlock, DocumentDefinition, TemplateDefinition } from '../utils/document-definition.types';
import {
  templateForLanguage,
  validateDocumentDefinition,
  validateTemplateDefinition,
} from '../utils/document-definition.validation';

import { resolveVersionMarkdown } from './document-building-blocks.service';
import { DocumentRenderService, type BuildingBlockMarkdownResolver } from './document-render.service';
import { normalizeTemplateDraft } from './document-template-drafts.util';

const MAX_LIST_LIMIT = 100;

type BuildingBlockRef = Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>;

/** Result of {@link DocumentTemplatesService.instantiate}. */
export interface InstantiatedTemplate {
  title: string;
  /** Single-language definition; building blocks stay references (drafts follow their latest version). */
  definition: DocumentDefinition;
  templateId: string;
  templateVersionId: string;
  templateNumber: string;
  version: number;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Archive keys of one language of a template version (`{tenant}/TPL-000001/v3/TPL-000001-v3-de.pdf|.json`). */
export function templateArtifactKeys(
  tenantId: string,
  number: string,
  version: number,
  language: OutputLanguage,
): { pdf: string; json: string } {
  const base = `${tenantId}/${number}/v${version}/${number}-v${version}-${language}`;

  return { pdf: `${base}.pdf`, json: `${base}.json` };
}

/**
 * Document templates (`TPL-000001`): multi-language drafts; publishing validates every language, pins the latest
 * building block versions and archives per language a sealed specimen PDF and the definition JSON (each with its own
 * Document ID) in `documents/templates` as an immutable version.
 */
@Injectable()
export class DocumentTemplatesService {
  constructor(
    private readonly repository: DocumentTemplatesRepository,
    private readonly buildingBlocks: DocumentBuildingBlocksRepository,
    private readonly numbers: DocumentNumberSequencesRepository,
    private readonly render: DocumentRenderService,
    private readonly storedFiles: StoredFileRegistryService,
    private readonly fileStorage: FileStorageService,
    private readonly platformSeal: PlatformPdfSealService,
    private readonly auditLog: BillingAuditLogService,
    private readonly notifications: BillingNotificationPublisher,
    @Optional() private readonly languages?: BillingOutputLanguageService,
    @Optional() private readonly search?: BillingSearchIndexService,
  ) {}

  /** Keeps the search index in step (name / number lookups); archived entries leave it. */
  private indexed<T extends DocumentTemplateEntity>(row: T): T {
    if (row.archivedAt) {
      this.search?.scheduleDelete('document-templates', row.id);
    } else {
      this.search?.scheduleUpsert('document-templates', mapDocumentTemplateToSearchDocument(row));
    }

    return row;
  }

  async list(params: {
    limit?: number;
    offset?: number;
    search?: string;
    includeArchived?: boolean;
  }): Promise<PaginatedDocumentTemplatesResponseDto> {
    const limit = Math.min(Math.max(params.limit ?? 20, 1), MAX_LIST_LIMIT);
    const offset = Math.max(params.offset ?? 0, 0);
    const { items, total } = await this.repository.list({
      limit,
      offset,
      search: params.search,
      includeArchived: params.includeArchived,
    });
    const versions = await this.repository.findVersionsByIds(
      items.map((item) => item.currentVersionId).filter((id): id is string => Boolean(id)),
    );
    const byId = new Map(versions.map((version) => [version.id, version]));

    return {
      items: items.map((item) =>
        this.toListItem(item, item.currentVersionId ? byId.get(item.currentVersionId) : undefined),
      ),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<DocumentTemplateResponseDto> {
    return await this.toDetail(await this.repository.findByIdOrThrow(id));
  }

  async create(dto: CreateDocumentTemplateDto, userId?: string): Promise<DocumentTemplateResponseDto> {
    const definition = dto.definition ? normalizeTemplateDraft(dto.definition) : this.emptyDefinition(dto.name);
    const allocated = await this.numbers.nextTemplateNumber();
    const template = await this.repository.create({
      number: allocated.number,
      numberScope: allocated.numberScope,
      name: dto.name,
      description: dto.description?.trim() || null,
      draftDefinition: definition,
      currentVersion: 0,
      currentVersionId: null,
      hasUnpublishedChanges: true,
      createdByUserId: userId ?? null,
    });

    return await this.toDetail(this.indexed(template));
  }

  async update(id: string, dto: UpdateDocumentTemplateDto): Promise<DocumentTemplateResponseDto> {
    const template = await this.repository.findByIdOrThrow(id);

    this.assertNotArchived(template);

    if (dto.name !== undefined) template.name = dto.name;

    if (dto.description !== undefined) template.description = dto.description?.trim() || null;

    if (dto.definition !== undefined) {
      template.draftDefinition = normalizeTemplateDraft(dto.definition);
      template.hasUnpublishedChanges = true;
    }

    return await this.toDetail(this.indexed(await this.repository.save(template)));
  }

  /**
   * Publishes the draft as the next version (admins only, checked by the controller): validates every language,
   * pins the latest building block versions, renders + seals + archives the specimen PDF and the definition JSON per
   * language, then stores the immutable version. The template row stays locked meanwhile, so concurrent publishes
   * never write the same version's files.
   */
  async publish(id: string, userId?: string): Promise<DocumentTemplateVersionResponseDto> {
    const tenantId = getTenantIdOrDefault();
    const { template, version } = await this.repository.withLockedTemplate(id, async (locked, manager) => {
      this.assertNotArchived(locked);

      if (locked.currentVersion > 0 && !locked.hasUnpublishedChanges) {
        throw new BadRequestException('The template has no unpublished changes');
      }

      const definition = locked.draftDefinition;
      const { versions: blockVersions, errors } = await this.pinBuildingBlocks(definition);

      errors.push(...validateTemplateDefinition(definition));

      if (!errors.length) {
        for (const language of definition.languages) {
          for (const error of validateDocumentDefinition(
            templateForLanguage(definition, language),
            this.resolverFor(blockVersions, language),
          )) {
            errors.push(`${language}: ${error}`);
          }
        }
      }

      if (errors.length) {
        throw new BadRequestException({ message: 'The template cannot be published', errors: [...new Set(errors)] });
      }

      const nextVersion = locked.currentVersion + 1;
      const publishedAt = new Date();
      const artifacts: Partial<Record<string, TemplateVersionArtifact>> = {};
      const pinned = Object.fromEntries([...blockVersions.entries()].map(([blockId, entry]) => [blockId, entry.id]));

      for (const language of definition.languages) {
        artifacts[language] = await this.archiveLanguage({
          tenantId,
          template: locked,
          definition,
          language,
          version: nextVersion,
          publishedAt,
          blockVersions,
          pinned,
        });
      }

      const created = await this.repository.createVersion(
        {
          templateId: locked.id,
          version: nextVersion,
          definition,
          buildingBlockVersions: pinned,
          artifacts,
          publishedByUserId: userId ?? null,
        },
        manager,
      );

      locked.currentVersion = created.version;
      locked.currentVersionId = created.id;
      locked.hasUnpublishedChanges = false;

      return { template: await this.repository.save(locked, manager), version: created };
    });

    await this.auditLog.log({
      process: 'document_template.publish',
      level: 'info',
      message: `Published template ${template.number} v${version.version}`,
      context: {
        adminUserId: userId,
        templateId: template.id,
        number: template.number,
        version: version.version,
        languages: version.definition.languages,
        buildingBlockVersions: version.buildingBlockVersions,
      },
    });
    this.notifications.publishDocumentTemplateVersionPublished({
      templateId: template.id,
      number: template.number,
      version: version.version,
      versionId: version.id,
      languages: version.definition.languages,
    });

    return this.toVersion(version, template);
  }

  async archive(id: string): Promise<DocumentTemplateResponseDto> {
    const template = await this.repository.findByIdOrThrow(id);

    if (!template.archivedAt) {
      template.archivedAt = new Date();
      await this.repository.save(template);
    }

    return await this.toDetail(this.indexed(template));
  }

  async unarchive(id: string): Promise<DocumentTemplateResponseDto> {
    const template = await this.repository.findByIdOrThrow(id);

    if (template.archivedAt) {
      template.archivedAt = null;
      await this.repository.save(template);
    }

    return await this.toDetail(this.indexed(template));
  }

  async listVersions(id: string): Promise<DocumentTemplateVersionResponseDto[]> {
    const template = await this.repository.findByIdOrThrow(id);

    return (await this.repository.listVersions(id)).map((version) => this.toVersion(version, template));
  }

  async getVersion(id: string, versionId: string): Promise<DocumentTemplateVersionResponseDto> {
    const template = await this.repository.findByIdOrThrow(id);

    return this.toVersion(await this.findVersionOrThrow(versionId, id), template);
  }

  /** The archived (sealed) specimen PDF of a version in one language. */
  async specimen(
    id: string,
    versionId: string,
    language: OutputLanguage,
  ): Promise<{ content: Buffer; fileName: string }> {
    const template = await this.repository.findByIdOrThrow(id);
    const version = await this.findVersionOrThrow(versionId, id);
    const artifact = version.artifacts?.[language];

    if (!artifact?.pdfStorageKey) {
      throw new NotFoundException(`Version ${version.version} has no specimen in language ${language}`);
    }

    return {
      content: await this.fileStorage.readFile(FileStorageScope.documentTemplates, artifact.pdfStorageKey),
      fileName: `${template.number}-v${version.version}-${language}.pdf`,
    };
  }

  /** Specimen PDF of the current draft in one language (not archived; latest published building block versions). */
  async preview(id: string, language: OutputLanguage): Promise<Buffer> {
    const template = await this.repository.findByIdOrThrow(id);
    const definition = template.draftDefinition;

    if (!(definition.languages ?? []).includes(language)) {
      throw new BadRequestException(`The template has no ${language} variant`);
    }

    const { versions } = await this.pinBuildingBlocks(definition);
    const rendered = await this.render.renderSpecimen(definition, language, this.resolverFor(versions, language), {
      specimenNotice: BILLING_MESSAGES.translate(language, 'documentRender.specimenNoticeDraft'),
      number: template.number,
    });

    return rendered.pdf;
  }

  /**
   * Single-language document definition of a published template version (new documents). Building blocks stay
   * references: drafts follow their latest version and sending freezes it.
   */
  async instantiate(templateVersionId: string, language: OutputLanguage): Promise<InstantiatedTemplate> {
    const version = await this.findVersionOrThrow(templateVersionId);
    const template = await this.repository.findByIdOrThrow(version.templateId);

    if (template.archivedAt) {
      throw new BadRequestException('Archived templates cannot be used for new documents');
    }

    if (!(version.definition.languages ?? []).includes(language)) {
      throw new BadRequestException(
        `Template ${template.number} v${version.version} is not available in language ${language}`,
      );
    }

    return {
      title: version.definition.title?.[language] ?? template.name,
      definition: templateForLanguage(version.definition, language),
      templateId: template.id,
      templateVersionId: version.id,
      templateNumber: template.number,
      version: version.version,
    };
  }

  /** Latest published version of each referenced building block; errors for unknown, unpublished or untranslated ones. */
  private async pinBuildingBlocks(
    definition: TemplateDefinition,
  ): Promise<{ versions: Map<string, DocumentBuildingBlockVersionEntity>; errors: string[] }> {
    const refs = (definition.blocks ?? []).filter(
      (block): block is Extract<TemplateDefinition['blocks'][number], { type: DocumentBlockType.BUILDING_BLOCK }> =>
        block?.type === DocumentBlockType.BUILDING_BLOCK && typeof block.buildingBlockId === 'string',
    );
    const ids = [...new Set(refs.map((ref) => ref.buildingBlockId))].filter((value) => /^[0-9a-f-]{36}$/i.test(value));
    const blocks = await this.buildingBlocks.findByIds(ids);
    const versionRows = await this.buildingBlocks.findVersionsByIds(
      blocks.map((block) => block.currentVersionId).filter((value): value is string => Boolean(value)),
    );
    const versionsById = new Map(versionRows.map((row) => [row.id, row]));
    const versions = new Map<string, DocumentBuildingBlockVersionEntity>();
    const errors: string[] = [];

    for (const ref of refs) {
      const block = blocks.find((entry) => entry.id === ref.buildingBlockId);
      const version = block?.currentVersionId ? versionsById.get(block.currentVersionId) : undefined;

      if (!block) {
        errors.push(`block "${ref.id}": building block not found`);
        continue;
      }

      if (!version) {
        errors.push(`block "${ref.id}": building block ${block.number} has no published version`);
        continue;
      }

      for (const language of definition.languages ?? []) {
        if (!(version.content.languages ?? []).includes(language)) {
          errors.push(`block "${ref.id}": building block ${block.number} has no ${language} variant`);
        }
      }

      versions.set(block.id, version);
    }

    return { versions, errors };
  }

  private resolverFor(
    versions: Map<string, DocumentBuildingBlockVersionEntity>,
    language: OutputLanguage,
  ): BuildingBlockMarkdownResolver {
    return (block: BuildingBlockRef) => {
      const version = versions.get(block.buildingBlockId);

      return version ? resolveVersionMarkdown(version, language, block.roleMap ?? {}, block.id)?.markdown : undefined;
    };
  }

  /** Renders, seals and archives the specimen PDF and writes the definition JSON of one language. */
  private async archiveLanguage(params: {
    tenantId: string;
    template: DocumentTemplateEntity;
    definition: TemplateDefinition;
    language: OutputLanguage;
    version: number;
    publishedAt: Date;
    blockVersions: Map<string, DocumentBuildingBlockVersionEntity>;
    pinned: Record<string, string>;
  }): Promise<TemplateVersionArtifact> {
    const { tenantId, template, definition, language, version, publishedAt, blockVersions } = params;
    const scope = FileStorageScope.documentTemplates;
    const keys = templateArtifactKeys(tenantId, template.number, version, language);
    const pdfReservation = await this.storedFiles.reserve(tenantId, scope, keys.pdf);
    const jsonReservation = await this.storedFiles.reserve(tenantId, scope, keys.json);
    const resolver = this.resolverFor(blockVersions, language);
    const rendered = await this.render.renderSpecimen(definition, language, resolver, {
      documentIdShort: pdfReservation.shas.short,
      number: `${template.number} v${version}`,
      specimenNotice: BILLING_MESSAGES.translate(language, 'documentRender.specimenNotice', {
        number: template.number,
        version,
      }),
      strictSources: true,
    });
    const sealed = await this.platformSeal.sealOrThrow(rendered.pdf, {
      tenantId,
      documentId: pdfReservation.shas.short,
      reason: `Template specimen ${template.number} v${version} (${language})`,
    });

    await this.fileStorage.writeFile(scope, keys.pdf, sealed);

    const pdfRow = await this.storedFiles.registerFromBuffer({
      tenantId,
      scope,
      storageKey: keys.pdf,
      content: sealed,
    });
    const single = templateForLanguage(definition, language);
    const frozen: DocumentDefinition = {
      roles: single.roles,
      blocks: single.blocks.map((block) => {
        if (block.type !== DocumentBlockType.BUILDING_BLOCK) return block;

        const blockVersion = blockVersions.get(block.buildingBlockId);
        const resolved = blockVersion
          ? resolveVersionMarkdown(blockVersion, language, block.roleMap ?? {}, block.id)
          : null;

        return resolved
          ? { ...block, versionId: resolved.versionId, version: resolved.version, markdown: resolved.markdown }
          : block;
      }),
    };
    const json = Buffer.from(
      `${JSON.stringify(
        {
          kind: 'decabill.document_template_version',
          schemaVersion: 1,
          documentId: jsonReservation.shas.short,
          specimenDocumentId: pdfReservation.shas.short,
          template: { id: template.id, number: template.number, name: template.name, version },
          language,
          publishedAt: publishedAt.toISOString(),
          title: definition.title?.[language] ?? '',
          buildingBlockVersions: params.pinned,
          definition: frozen,
          pageCount: rendered.pageCount,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    await this.fileStorage.writeFile(scope, keys.json, json);

    const jsonRow = await this.storedFiles.registerFromBuffer({
      tenantId,
      scope,
      storageKey: keys.json,
      content: json,
    });

    return {
      pdfStorageKey: keys.pdf,
      pdfStoredFileId: pdfRow.id,
      pdfDocumentId: pdfReservation.shas.short,
      jsonStorageKey: keys.json,
      jsonStoredFileId: jsonRow.id,
      jsonDocumentId: jsonReservation.shas.short,
    };
  }

  private async findVersionOrThrow(versionId: string, templateId?: string): Promise<DocumentTemplateVersionEntity> {
    const version = await this.repository.findVersion(versionId, templateId);

    if (!version) {
      throw new NotFoundException(`Template version ${versionId} not found`);
    }

    return version;
  }

  private assertNotArchived(template: DocumentTemplateEntity): void {
    if (template.archivedAt) {
      throw new BadRequestException('Archived templates cannot be changed');
    }
  }

  private emptyDefinition(name: string): TemplateDefinition {
    const language = this.languages?.defaultLanguage() ?? 'en';

    return { languages: [language], title: { [language]: name }, roles: [], blocks: [] };
  }

  private toListItem(
    template: DocumentTemplateEntity,
    current?: DocumentTemplateVersionEntity | null,
  ): DocumentTemplateListItemDto {
    return {
      id: template.id,
      number: template.number,
      name: template.name,
      description: template.description ?? null,
      languages: template.draftDefinition?.languages ?? [],
      currentVersion: template.currentVersion,
      currentVersionId: template.currentVersionId ?? null,
      publishedLanguages: current?.definition?.languages ?? [],
      hasUnpublishedChanges: template.hasUnpublishedChanges,
      createdAt: template.createdAt?.toISOString(),
      updatedAt: template.updatedAt?.toISOString(),
      archivedAt: iso(template.archivedAt),
    };
  }

  private async toDetail(template: DocumentTemplateEntity): Promise<DocumentTemplateResponseDto> {
    const current = template.currentVersionId
      ? await this.repository.findVersion(template.currentVersionId, template.id)
      : null;

    return {
      ...this.toListItem(template, current),
      definition: template.draftDefinition,
      validationErrors: validateTemplateDefinition(template.draftDefinition),
    };
  }

  private toVersion(
    version: DocumentTemplateVersionEntity,
    template: Pick<DocumentTemplateEntity, 'number'>,
  ): DocumentTemplateVersionResponseDto {
    return {
      id: version.id,
      templateId: version.templateId,
      number: template.number,
      version: version.version,
      languages: version.definition?.languages ?? [],
      definition: version.definition,
      buildingBlockVersions: version.buildingBlockVersions ?? {},
      artifacts: Object.entries(version.artifacts ?? {})
        .filter((entry): entry is [string, TemplateVersionArtifact] => Boolean(entry[1]))
        .map(([language, artifact]) => ({
          language,
          specimenDocumentId: artifact.pdfDocumentId,
          specimenStoredFileId: artifact.pdfStoredFileId,
          definitionDocumentId: artifact.jsonDocumentId,
          definitionStoredFileId: artifact.jsonStoredFileId,
        })),
      publishedByUserId: version.publishedByUserId ?? null,
      publishedAt: version.publishedAt?.toISOString(),
    };
  }
}
