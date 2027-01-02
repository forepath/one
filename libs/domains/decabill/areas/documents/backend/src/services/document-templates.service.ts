import {
  type DocumentTemplateResponse,
  type DocumentTemplateVersionResponse,
  type PaginatedDocumentTemplatesResponse,
  type TemplateDefinition,
} from '@decabill/documents-api';
import { OUTPUT_LANGUAGE, type OutputLanguageApi, AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { DOCUMENT_TEXTS } from '../constants/document-texts.constants';
import { DOCUMENT_TEMPLATE_ENTRY_VERSION } from '../constants/document-versions.constants';
import type { CreateDocumentTemplateDto, UpdateDocumentTemplateDto } from '../dto/document-template.dto';
import type { DocumentTemplateVersionEntity } from '../entities/document-template-version.entity';
import type { DocumentTemplateEntity } from '../entities/document-template.entity';
import { DocumentNumberSequencesRepository } from '../repositories/document-number-sequences.repository';
import { DocumentTemplatesRepository } from '../repositories/document-templates.repository';
import type { InstantiatedTemplate } from '../types/document-templates.types';
import type { TemplateVersionArtifact } from '../types/template-version-artifacts.types';
import {
  templateForLanguage,
  validateDocumentDefinition,
  validateTemplateDefinition,
} from '../utils/document-definition.utils';
import { normalizeTemplateDraft } from '../utils/document-template-drafts.utils';
import { mapDocumentTemplateToSearchDocument } from '../utils/documents-search-document.utils';
import { mapTemplateListItem, mapTemplateVersion } from '../utils/template-responses.utils';

import { DocumentTemplateArchiveService } from './document-template-archive.service';
import { DocumentsEventsService } from './documents-events.service';
import { DocumentRenderService } from './rendering/document-render.service';

const MAX_LIST_LIMIT = 100;

/**
 * Document templates (`TPL-000001`): multi-language drafts; publishing validates every language, pins the latest
 * building block versions and archives per language a sealed specimen PDF and the definition JSON (each with its own
 * Document ID) in `documents/templates` as an immutable version.
 */
@Injectable()
export class DocumentTemplatesService {
  constructor(
    private readonly repository: DocumentTemplatesRepository,
    private readonly numbers: DocumentNumberSequencesRepository,
    private readonly archives: DocumentTemplateArchiveService,
    private readonly render: DocumentRenderService,
    private readonly fileStorage: FileStorageService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly notifications: DocumentsEventsService,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
  ) {}

  async list(params: {
    limit?: number;
    offset?: number;
    search?: string;
    includeArchived?: boolean;
  }): Promise<PaginatedDocumentTemplatesResponse> {
    const limit = Math.min(Math.max(params.limit ?? 20, 1), MAX_LIST_LIMIT);
    const offset = Math.max(params.offset ?? 0, 0);
    const { items, total } = await this.repository.list({
      limit,
      offset,
      search: params.search,
      includeArchived: params.includeArchived,
    });
    const versions = await this.repository.listVersionsByIds(
      items.map((item) => item.currentVersionId).filter((id): id is string => Boolean(id)),
    );
    const byId = new Map(versions.map((version) => [version.id, version]));

    return {
      items: items.map((item) =>
        mapTemplateListItem(item, item.currentVersionId ? byId.get(item.currentVersionId) : undefined),
      ),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<DocumentTemplateResponse> {
    return await this.toDetail(await this.repository.getById(id));
  }

  async create(dto: CreateDocumentTemplateDto, userId?: string): Promise<DocumentTemplateResponse> {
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

  async update(id: string, dto: UpdateDocumentTemplateDto): Promise<DocumentTemplateResponse> {
    const template = await this.repository.getById(id);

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
  async publish(id: string, userId?: string): Promise<DocumentTemplateVersionResponse> {
    const tenantId = getTenantIdOrDefault();
    const { template, version } = await this.repository.withLockedTemplate(id, async (locked, manager) => {
      this.assertNotArchived(locked);

      if (locked.currentVersion > 0 && !locked.hasUnpublishedChanges) {
        throw new BadRequestException('The template has no unpublished changes');
      }

      const definition = locked.draftDefinition;
      const { versions: blockVersions, errors } = await this.archives.pinBuildingBlocks(definition);

      errors.push(...validateTemplateDefinition(definition));

      if (!errors.length) {
        for (const language of definition.languages) {
          for (const error of validateDocumentDefinition(
            templateForLanguage(definition, language),
            this.archives.resolverFor(blockVersions, language),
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
        artifacts[language] = await this.archives.archiveLanguage({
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

    return mapTemplateVersion(version, template);
  }

  async archive(id: string): Promise<DocumentTemplateResponse> {
    const template = await this.repository.getById(id);

    if (!template.archivedAt) {
      template.archivedAt = new Date();
      await this.repository.save(template);
    }

    return await this.toDetail(this.indexed(template));
  }

  async unarchive(id: string): Promise<DocumentTemplateResponse> {
    const template = await this.repository.getById(id);

    if (template.archivedAt) {
      template.archivedAt = null;
      await this.repository.save(template);
    }

    return await this.toDetail(this.indexed(template));
  }

  async listVersions(id: string): Promise<DocumentTemplateVersionResponse[]> {
    const template = await this.repository.getById(id);

    return (await this.repository.listVersions(id)).map((version) => mapTemplateVersion(version, template));
  }

  async getVersion(id: string, versionId: string): Promise<DocumentTemplateVersionResponse> {
    const template = await this.repository.getById(id);

    return mapTemplateVersion(await this.getVersionRow(versionId, id), template);
  }

  /** The archived (sealed) specimen PDF of a version in one language. */
  async specimen(
    id: string,
    versionId: string,
    language: OutputLanguage,
  ): Promise<{ content: Buffer; fileName: string }> {
    const template = await this.repository.getById(id);
    const version = await this.getVersionRow(versionId, id);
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
    const template = await this.repository.getById(id);
    const definition = template.draftDefinition;

    if (!(definition.languages ?? []).includes(language)) {
      throw new BadRequestException(`The template has no ${language} variant`);
    }

    const { versions } = await this.archives.pinBuildingBlocks(definition);
    const rendered = await this.render.renderSpecimen(
      definition,
      language,
      this.archives.resolverFor(versions, language),
      {
        specimenNotice: DOCUMENT_TEXTS.translate(language, 'documentRender.specimenNoticeDraft'),
        number: template.number,
      },
    );

    return rendered.pdf;
  }

  /**
   * Single-language document definition of a published template version (new documents). Building blocks stay
   * references: drafts follow their latest version and sending freezes it.
   */
  async instantiate(templateVersionId: string, language: OutputLanguage): Promise<InstantiatedTemplate> {
    const version = await this.getVersionRow(templateVersionId);
    const template = await this.repository.getById(version.templateId);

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

  /** Keeps the search index in step (name / number lookups); archived entries leave it. */
  private indexed<T extends DocumentTemplateEntity>(row: T): T {
    if (row.archivedAt) {
      this.search?.scheduleDelete('document-templates', row.id);
    } else {
      this.search?.scheduleUpsert('document-templates', mapDocumentTemplateToSearchDocument(row));
    }

    return row;
  }

  private async getVersionRow(versionId: string, templateId?: string): Promise<DocumentTemplateVersionEntity> {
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

  private async toDetail(template: DocumentTemplateEntity): Promise<DocumentTemplateResponse> {
    const current = template.currentVersionId
      ? await this.repository.findVersion(template.currentVersionId, template.id)
      : null;

    return {
      ...mapTemplateListItem(template, current),
      entryVersion: DOCUMENT_TEMPLATE_ENTRY_VERSION.of(template),
      definition: template.draftDefinition,
      validationErrors: validateTemplateDefinition(template.draftDefinition),
    };
  }
}
