import {
  type ReindexedPage,
  SEARCH_SOURCES,
  type SearchDocument,
  type SearchIdsLookup,
  type SearchIdsOptions,
  type SearchIdsResult,
  type SearchIndexApi,
  type SearchIndexSource,
  type SearchSourcesApi,
} from '@forepath/search-index-api';
import { OpenSearchService } from '@forepath/shared/backend/util-opensearch';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { SEARCH_AREA_OPTIONS } from '../constants/search-area.tokens';
import type { SearchIndexAreaOptions } from '../types/search-area.types';

const PAGE_SIZE = 100;

@Injectable()
export class SearchIndexService implements SearchIndexApi {
  private readonly logger = new Logger(SearchIndexService.name);
  private readonly ensuredIndexes = new Set<string>();

  constructor(
    private readonly openSearch: OpenSearchService,
    @Inject(SEARCH_AREA_OPTIONS) private readonly options: SearchIndexAreaOptions,
    @Optional() @Inject(SEARCH_SOURCES) private readonly sources?: SearchSourcesApi,
  ) {}

  isEnabled(): boolean {
    return this.openSearch.isEnabled();
  }

  listEntityTypes(): string[] {
    return this.sources?.listSources().map(({ kind }) => kind.entityType) ?? [];
  }

  async upsert(entityType: string, document: SearchDocument): Promise<void> {
    if (!this.isEnabled()) return;

    const complete = (await this.findSource(entityType)?.complete?.(document)) ?? document;

    await this.openSearch.indexDocument(await this.ensureIndex(entityType), complete.id, { ...complete });
  }

  async bulkUpsert(entityType: string, documents: readonly SearchDocument[]): Promise<void> {
    if (!this.isEnabled()) return;

    // The index is there afterwards, even without a record.
    const index = await this.ensureIndex(entityType);

    if (documents.length === 0) return;

    await this.openSearch.bulkUpsert(
      index,
      documents.map((document) => ({ id: document.id, document: { ...document } })),
    );
  }

  async delete(entityType: string, id: string): Promise<void> {
    if (this.isEnabled()) await this.openSearch.deleteDocument(await this.ensureIndex(entityType), id);
  }

  scheduleUpsert(entityType: string, document: SearchDocument): void {
    void this.upsert(entityType, document).catch((error: unknown) => {
      this.logger.warn(`Search upsert failed for ${entityType}/${document.id}: ${(error as Error).message}`);
    });
  }

  scheduleDelete(entityType: string, id: string): void {
    void this.delete(entityType, id).catch((error: unknown) => {
      this.logger.warn(`Search delete failed for ${entityType}/${id}: ${(error as Error).message}`);
    });
  }

  async searchIds(entityType: string, query: string, options: SearchIdsOptions = {}): Promise<SearchIdsLookup> {
    if (!this.isEnabled()) return null;

    const filters = this.filtersOf(options);
    const index = await this.ensureIndex(entityType);

    try {
      return await this.searchIn(index, entityType, query, { ...options, extraFilters: filters });
    } catch (error) {
      this.logger.warn(`OpenSearch search failed for ${entityType}: ${(error as Error).message}`);

      return null;
    }
  }

  async searchIdsOrThrow(entityType: string, query: string, options: SearchIdsOptions = {}): Promise<SearchIdsResult> {
    if (!this.isEnabled()) return { ids: [], total: 0 };

    const filters = this.filtersOf(options);

    return await this.searchIn(await this.ensureIndex(entityType), entityType, query, {
      ...options,
      extraFilters: filters,
    });
  }

  async reindexPage(entityType: string, offset: number, limit = PAGE_SIZE): Promise<ReindexedPage> {
    const source = this.findSource(entityType);

    if (!this.isEnabled() || !source) return { processed: 0, hasMore: false };

    const tenantId = this.options.tenantId?.() ?? '';
    const documents = await source.listDocuments({ tenantId, offset, limit });

    await this.bulkUpsert(entityType, documents);

    return { processed: documents.length, hasMore: documents.length >= limit };
  }

  private findSource(entityType: string): SearchIndexSource | null {
    return this.sources?.listSources().find(({ kind }) => kind.entityType === entityType) ?? null;
  }

  private filtersOf({ tenantId, extraFilters }: SearchIdsOptions): NonNullable<SearchIdsOptions['extraFilters']> {
    const tenantOfRequest = this.options.tenantId;

    return { ...(tenantOfRequest ? { tenantId: tenantId ?? tenantOfRequest() } : {}), ...extraFilters };
  }

  private async searchIn(
    index: string,
    entityType: string,
    query: string,
    { fields, extraFilters, offset, limit }: SearchIdsOptions,
  ): Promise<SearchIdsResult> {
    const { hits, total } = await this.openSearch.search({
      index,
      query,
      fields: [...(fields ?? this.findSource(entityType)?.kind.fields ?? [])],
      filters: extraFilters,
      from: offset,
      size: limit,
    });

    return { ids: hits.map(({ id }) => id).filter(Boolean), total };
  }

  private async ensureIndex(entityType: string): Promise<string> {
    const index = this.openSearch.indexName(entityType);

    if (!this.ensuredIndexes.has(index)) {
      await this.openSearch.ensureIndex(index, this.options.mappings);
      this.ensuredIndexes.add(index);
    }

    return index;
  }
}
