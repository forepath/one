import {
  findSearchIds,
  hydrateBySearchIds,
  SEARCH_INDEX,
  type SearchIndexApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  OPENCODE_PROVIDERS_MODELS_DEV_URL,
  OPENCODE_PROVIDERS_SEARCH_TYPE,
} from '../constants/opencode-providers.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';
import { OpencodeProviderDto, OpencodeProvidersListDto } from '../dto/opencode-providers.dto';
import type { OpencodeProviderEntity } from '../entities/opencode-provider.entity';
import { OpencodeProvidersRepository } from '../repositories/opencode-providers.repository';
import type {
  ModelsDevProviderEntry,
  OpencodeCatalogListParams,
  OpencodeCatalogPage,
  OpencodeProvidersRefreshResult,
} from '../types/opencode-catalog.types';
import { toProviderDto, toProviderFromCatalog, toProviderSearchDocument } from '../utils/opencode-providers.utils';

/**
 * DB-backed catalog of OpenCode LLM providers sourced from models.dev.
 */
@Injectable()
export class OpencodeProvidersCatalogService {
  private readonly logger = new Logger(OpencodeProvidersCatalogService.name);

  constructor(
    private readonly providers: OpencodeProvidersRepository,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async count(): Promise<number> {
    return await this.providers.count();
  }

  async isEmpty(): Promise<boolean> {
    return (await this.count()) === 0;
  }

  /** True when providers exist but every row has an empty models list (stale bootstrap). */
  async hasOnlyEmptyModels(): Promise<boolean> {
    const count = await this.count();

    if (count === 0) {
      return false;
    }

    return (await this.providers.countWithModels()) === 0;
  }

  /**
   * True when models exist but none carries a models.dev `status`: the catalog was stored before statuses were kept
   * (models.dev always lists some deprecated / alpha / beta models), so it needs one refresh to show them.
   */
  async hasNoModelStatus(): Promise<boolean> {
    const { hasModels, hasStatus } = await this.providers.readModelStatus();

    return hasModels && !hasStatus;
  }

  async listProviders(params: OpencodeCatalogListParams): Promise<OpencodeProvidersListDto> {
    const { items, total } = (await this.searchByIndex(params)) ?? (await this.providers.listPage(params));

    return { providers: items.map((row) => toProviderDto(row)), total, limit: params.limit, offset: params.offset };
  }

  /** Catalog entries for `ids` (unknown ids are skipped). */
  async listProvidersByIds(ids: readonly string[]): Promise<OpencodeProviderDto[]> {
    const unique = [...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))];

    if (unique.length === 0) {
      return [];
    }

    const rows = await this.providers.listByIds(unique);

    return rows.map((row) => toProviderDto(row));
  }

  async getProviderOrThrow(id: string): Promise<OpencodeProviderDto> {
    const trimmed = id.trim();

    if (!trimmed) {
      throw new NotFoundException('Provider not found');
    }

    const row = await this.providers.findById(trimmed);

    if (!row) {
      throw new NotFoundException('Provider not found');
    }

    return toProviderDto(row);
  }

  /**
   * Fetches models.dev and upserts the catalog; removes stale ids not present upstream.
   */
  async refreshFromModelsDev(): Promise<OpencodeProvidersRefreshResult> {
    const url = OPENCODE_SETTINGS.values.providersCatalogUrl ?? OPENCODE_PROVIDERS_MODELS_DEV_URL;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as Record<string, ModelsDevProviderEntry>;
    const mapped = Object.values(payload)
      .map((entry) => toProviderFromCatalog(entry))
      .filter((entry): entry is OpencodeProviderDto => entry !== null)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

    if (mapped.length === 0) {
      throw new Error(`models.dev catalog at ${url} contained no valid providers`);
    }

    const now = new Date();
    const rows = mapped.map((provider) =>
      this.providers.create({
        id: provider.id,
        name: provider.name,
        env: provider.env,
        models: provider.models,
        npm: provider.npm ?? null,
        api: provider.api ?? null,
        updatedAt: now,
      }),
    );

    await this.providers.upsert(rows);

    const { ids: removedIds, removed } = await this.providers.deleteExcept(mapped.map((provider) => provider.id));

    void this.searchIndex.bulkUpsertSafe(
      OPENCODE_PROVIDERS_SEARCH_TYPE,
      rows.map((row) => toProviderSearchDocument(row)),
    );

    for (const id of removedIds) {
      void this.searchIndex.deleteSafe(OPENCODE_PROVIDERS_SEARCH_TYPE, id);
    }

    this.logger.log(`Refreshed OpenCode providers catalog: upserted=${mapped.length} removed=${removed}`);

    return { upserted: mapped.length, removed };
  }

  /** `null` when the database has to be searched instead. */
  private async searchByIndex({
    search,
    limit,
    offset,
  }: OpencodeCatalogListParams): Promise<OpencodeCatalogPage<OpencodeProviderEntity> | null> {
    const lookup = await findSearchIds(
      this.searchIndex,
      { entityType: OPENCODE_PROVIDERS_SEARCH_TYPE, query: search, instanceScoped: true, limit, offset },
      this.logger,
    );

    return await hydrateBySearchIds(
      lookup,
      (ids) => this.providers.listByIds(ids),
      (row) => row.id,
    );
  }
}
