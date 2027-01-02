import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import type { OutputLanguage } from '@forepath/shared/backend';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { mapDocumentBuildingBlockToSearchDocument } from '../../search/documents/documents-search-document.utils';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import type {
  CreateDocumentBuildingBlockDto,
  DocumentBuildingBlockListItemDto,
  DocumentBuildingBlockResponseDto,
  DocumentBuildingBlockVersionResponseDto,
  PaginatedDocumentBuildingBlocksResponseDto,
  UpdateDocumentBuildingBlockDto,
} from '../dto/document-building-block.dto';
import type { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import type { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import { DocumentBuildingBlocksRepository } from '../repositories/document-building-blocks.repository';
import { DocumentNumberSequencesRepository } from '../repositories/document-number-sequences.repository';
import type { BuildingBlockContent } from '../utils/document-definition.types';
import { validateBuildingBlockContent } from '../utils/document-definition.validation';
import { mapBuildingBlockFields } from '../utils/document-tokens.util';

import { normalizeBuildingBlockDraft } from './document-template-drafts.util';

/** Resolved markdown of a building block reference in one language. */
export interface ResolvedBuildingBlockMarkdown {
  /** Role-mapped markdown with field ids prefixed by the block instance id. */
  markdown: string;
  versionId: string;
  version: number;
  title: string;
}

const MAX_LIST_LIMIT = 100;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/**
 * Reusable text building blocks (`BLK-000001`): multi-language drafts, publishing creates immutable versions. Drafts
 * and templates use the latest published version; sending a document freezes the exact version.
 */
@Injectable()
export class DocumentBuildingBlocksService {
  constructor(
    private readonly repository: DocumentBuildingBlocksRepository,
    private readonly numbers: DocumentNumberSequencesRepository,
    private readonly auditLog: BillingAuditLogService,
    private readonly notifications: BillingNotificationPublisher,
    @Optional() private readonly languages?: BillingOutputLanguageService,
    @Optional() @Inject(SEARCH_INDEX) private readonly search?: SearchIndexApi,
  ) {}

  /** Keeps the search index in step (name / number lookups); archived entries leave it. */
  private indexed<T extends DocumentBuildingBlockEntity>(row: T): T {
    if (row.archivedAt) {
      this.search?.scheduleDelete('document-building-blocks', row.id);
    } else {
      this.search?.scheduleUpsert('document-building-blocks', mapDocumentBuildingBlockToSearchDocument(row));
    }

    return row;
  }

  async list(params: {
    limit?: number;
    offset?: number;
    search?: string;
    includeArchived?: boolean;
  }): Promise<PaginatedDocumentBuildingBlocksResponseDto> {
    const limit = Math.min(Math.max(params.limit ?? 20, 1), MAX_LIST_LIMIT);
    const offset = Math.max(params.offset ?? 0, 0);
    const { items, total } = await this.repository.list({
      limit,
      offset,
      search: params.search,
      includeArchived: params.includeArchived,
    });

    return { items: items.map((block) => this.toListItem(block)), total, limit, offset };
  }

  async get(id: string): Promise<DocumentBuildingBlockResponseDto> {
    return await this.toDetail(await this.repository.findByIdOrThrow(id));
  }

  async create(dto: CreateDocumentBuildingBlockDto, userId?: string): Promise<DocumentBuildingBlockResponseDto> {
    const content = dto.content ? normalizeBuildingBlockDraft(dto.content) : this.emptyContent(dto.name);
    const allocated = await this.numbers.nextBuildingBlockNumber();
    const block = await this.repository.create({
      number: allocated.number,
      numberScope: allocated.numberScope,
      name: dto.name,
      category: dto.category?.trim() || null,
      locked: dto.locked ?? true,
      draftContent: content,
      currentVersion: 0,
      currentVersionId: null,
      hasUnpublishedChanges: true,
      createdByUserId: userId ?? null,
    });

    return await this.toDetail(this.indexed(block));
  }

  async update(id: string, dto: UpdateDocumentBuildingBlockDto): Promise<DocumentBuildingBlockResponseDto> {
    const block = await this.repository.findByIdOrThrow(id);

    this.assertNotArchived(block);

    if (dto.name !== undefined) block.name = dto.name;

    if (dto.category !== undefined) block.category = dto.category?.trim() || null;

    if (dto.locked !== undefined) block.locked = dto.locked;

    if (dto.content !== undefined) {
      block.draftContent = normalizeBuildingBlockDraft(dto.content);
      block.hasUnpublishedChanges = true;
    }

    return await this.toDetail(this.indexed(await this.repository.save(block)));
  }

  /** Validates the draft and stores it as the next immutable version (admins only, checked by the controller). */
  async publish(id: string, userId?: string): Promise<DocumentBuildingBlockVersionResponseDto> {
    const { block, version } = await this.repository.withLockedBlock(id, async (locked, manager) => {
      this.assertNotArchived(locked);

      if (locked.currentVersion > 0 && !locked.hasUnpublishedChanges) {
        throw new BadRequestException('The building block has no unpublished changes');
      }

      const errors = buildingBlockPublishErrors(locked.draftContent);

      if (errors.length) {
        throw new BadRequestException({ message: 'The building block cannot be published', errors });
      }

      const created = await this.repository.createVersion(
        {
          blockId: locked.id,
          version: locked.currentVersion + 1,
          content: locked.draftContent,
          publishedByUserId: userId ?? null,
        },
        manager,
      );

      locked.currentVersion = created.version;
      locked.currentVersionId = created.id;
      locked.hasUnpublishedChanges = false;

      return { block: await this.repository.save(locked, manager), version: created };
    });

    await this.auditLog.log({
      process: 'document_building_block.publish',
      level: 'info',
      message: `Published building block ${block.number} v${version.version}`,
      context: { adminUserId: userId, buildingBlockId: block.id, number: block.number, version: version.version },
    });
    this.notifications.publishDocumentBuildingBlockVersionPublished({
      buildingBlockId: block.id,
      number: block.number,
      version: version.version,
      versionId: version.id,
      languages: version.content.languages ?? [],
    });

    return this.toVersion(version, block);
  }

  async archive(id: string): Promise<DocumentBuildingBlockResponseDto> {
    const block = await this.repository.findByIdOrThrow(id);

    if (!block.archivedAt) {
      block.archivedAt = new Date();
      await this.repository.save(block);
    }

    return await this.toDetail(this.indexed(block));
  }

  async unarchive(id: string): Promise<DocumentBuildingBlockResponseDto> {
    const block = await this.repository.findByIdOrThrow(id);

    if (block.archivedAt) {
      block.archivedAt = null;
      await this.repository.save(block);
    }

    return await this.toDetail(this.indexed(block));
  }

  async listVersions(id: string): Promise<DocumentBuildingBlockVersionResponseDto[]> {
    const block = await this.repository.findByIdOrThrow(id);

    return (await this.repository.listVersions(id)).map((version) => this.toVersion(version, block));
  }

  async getVersion(id: string, versionId: string): Promise<DocumentBuildingBlockVersionResponseDto> {
    const block = await this.repository.findByIdOrThrow(id);
    const version = await this.repository.findVersion(versionId, id);

    if (!version) {
      throw new NotFoundException(`Version ${versionId} of building block ${id} not found`);
    }

    return this.toVersion(version, block);
  }

  /** Latest published version of a block of the tenant (`null` when never published or unknown). */
  async latestVersion(blockId: string): Promise<DocumentBuildingBlockVersionEntity | null> {
    const block = await this.repository.findById(blockId);

    if (!block?.currentVersionId) {
      return null;
    }

    return await this.repository.findVersion(block.currentVersionId, block.id);
  }

  /**
   * Markdown of the latest published version in `language`, role placeholders mapped to document roles and field ids
   * prefixed with the block instance id. `null` when the block is unknown, unpublished or lacks the language.
   */
  async resolveMarkdown(
    blockId: string,
    language: OutputLanguage,
    roleMap: Record<string, string>,
    blockInstanceId: string,
  ): Promise<ResolvedBuildingBlockMarkdown | null> {
    const version = await this.latestVersion(blockId);

    return version ? resolveVersionMarkdown(version, language, roleMap, blockInstanceId) : null;
  }

  /** Same as {@link resolveMarkdown} for an exact version (frozen template versions). */
  async resolveVersionMarkdownById(
    versionId: string,
    language: OutputLanguage,
    roleMap: Record<string, string>,
    blockInstanceId: string,
  ): Promise<ResolvedBuildingBlockMarkdown | null> {
    const version = await this.repository.findVersion(versionId);

    return version ? resolveVersionMarkdown(version, language, roleMap, blockInstanceId) : null;
  }

  private assertNotArchived(block: DocumentBuildingBlockEntity): void {
    if (block.archivedAt) {
      throw new BadRequestException('Archived building blocks cannot be changed');
    }
  }

  private emptyContent(name: string): BuildingBlockContent {
    const language = this.languages?.defaultLanguage() ?? 'en';

    return { languages: [language], title: { [language]: name }, markdown: { [language]: '' }, roles: [] };
  }

  private toListItem(block: DocumentBuildingBlockEntity): DocumentBuildingBlockListItemDto {
    return {
      id: block.id,
      number: block.number,
      name: block.name,
      category: block.category ?? null,
      locked: block.locked,
      languages: block.draftContent?.languages ?? [],
      currentVersion: block.currentVersion,
      currentVersionId: block.currentVersionId ?? null,
      hasUnpublishedChanges: block.hasUnpublishedChanges,
      createdAt: block.createdAt?.toISOString(),
      updatedAt: block.updatedAt?.toISOString(),
      archivedAt: iso(block.archivedAt),
    };
  }

  private async toDetail(block: DocumentBuildingBlockEntity): Promise<DocumentBuildingBlockResponseDto> {
    const published = block.currentVersionId
      ? await this.repository.findVersion(block.currentVersionId, block.id)
      : null;

    return {
      ...this.toListItem(block),
      content: block.draftContent,
      validationErrors: buildingBlockPublishErrors(block.draftContent),
      publishedContent: published?.content ?? null,
    };
  }

  private toVersion(
    version: DocumentBuildingBlockVersionEntity,
    block: Pick<DocumentBuildingBlockEntity, 'number'>,
  ): DocumentBuildingBlockVersionResponseDto {
    return {
      id: version.id,
      blockId: version.blockId,
      number: block.number,
      version: version.version,
      languages: version.content?.languages ?? [],
      content: version.content,
      publishedByUserId: version.publishedByUserId ?? null,
      publishedAt: version.publishedAt?.toISOString(),
    };
  }
}

/** Everything that blocks publishing: the shared validation plus a non-empty text in every language. */
export function buildingBlockPublishErrors(content: BuildingBlockContent): string[] {
  const errors = validateBuildingBlockContent(content);

  for (const language of content?.languages ?? []) {
    const markdown = content.markdown?.[language];

    if (typeof markdown === 'string' && !markdown.trim()) {
      errors.push(`text (${language}) is required`);
    }
  }

  return errors;
}

/** Role-mapped, prefixed markdown of a version in one language (`null` when the language is missing). */
export function resolveVersionMarkdown(
  version: Pick<DocumentBuildingBlockVersionEntity, 'id' | 'version' | 'content'>,
  language: OutputLanguage,
  roleMap: Record<string, string>,
  blockInstanceId: string,
): ResolvedBuildingBlockMarkdown | null {
  const markdown = version.content?.markdown?.[language];

  if (typeof markdown !== 'string' || !(version.content.languages ?? []).includes(language)) {
    return null;
  }

  return {
    markdown: mapBuildingBlockFields(markdown, roleMap ?? {}, blockInstanceId),
    versionId: version.id,
    version: version.version,
    title: version.content.title?.[language] ?? '',
  };
}
