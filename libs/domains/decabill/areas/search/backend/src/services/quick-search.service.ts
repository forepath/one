import {
  type HostQuickSearchSource,
  QUICK_SEARCH_RECORDS,
  type QuickSearchAccessRule,
  type QuickSearchArea,
  type QuickSearchRecordsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { SEARCH_INDEX, type SearchIdsLookup, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { QUICK_SEARCH_MAX_HITS } from '../constants/quick-search.constants';
import type { QuickSearchHitDto } from '../dto/quick-search.dto';
import { QuickSearchRepository } from '../repositories/quick-search.repository';
import type { QuickSearchUser } from '../types/quick-search.types';
import { inQuickSearchOrder, type RankedHit, toHits, visibleFields } from '../utils/quick-search-source.utils';
import { maySearch, normalizeQuickSearchQuery } from '../utils/quick-search.utils';

import { AddonPagesService } from './addon-pages.service';

/** Index hits considered per group; more than shown, because ids the database refuses drop out. */
const INDEX_CANDIDATES = 50;
/** Queries one search runs at a time, so a search never takes the whole connection pool. */
const PARALLEL_QUERIES = 4;

/** Several sources ask the same index. */
type Lookups = Map<string, Promise<SearchIdsLookup>>;

/**
 * Finds the records the caller may open, in both parts of the console. Access is decided twice: a source the caller's
 * role or token scopes do not cover is never asked, and every hit is read from the database with tenant, owner and
 * visibility conditions. The search index only proposes ids, so stale or foreign documents cannot become hits.
 */
@Injectable()
export class QuickSearchService {
  private readonly logger = new Logger(QuickSearchService.name);

  constructor(
    private readonly rows: QuickSearchRepository,
    private readonly addonPages: AddonPagesService,
    @Inject(QUICK_SEARCH_RECORDS) private readonly records: QuickSearchRecordsApi,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
  ) {}

  async search(user: QuickSearchUser, rawQuery: unknown, area?: QuickSearchArea): Promise<QuickSearchHitDto[]> {
    const query = normalizeQuickSearchQuery(rawQuery);

    if (!query) return [];

    const sources = await this.listSourcesFor(user, area);
    const lookups: Lookups = new Map();
    const results: RankedHit[][] = sources.map(() => []);
    const pending = sources.entries();
    let failures = 0;
    const work = async (): Promise<void> => {
      for (const [position, source] of pending) {
        try {
          results[position] = await this.searchSource(source, user, query, lookups);
        } catch (error) {
          failures += 1;
          this.logger.error(`Quick search of ${source.area} ${source.type} failed: ${(error as Error).message}`);
        }
      }
    };

    await Promise.all(Array.from({ length: PARALLEL_QUERIES }, work));

    if (failures > 0 && failures === sources.length) throw new Error('Quick search failed');

    return results
      .flat()
      .sort((a, b) => a.rank - b.rank)
      .slice(0, QUICK_SEARCH_MAX_HITS)
      .map(({ hit }) => hit);
  }

  private async listSourcesFor(user: QuickSearchUser, area?: QuickSearchArea): Promise<HostQuickSearchSource[]> {
    const mayAsk = (source: QuickSearchAccessRule): boolean =>
      (!area || source.area === area) && maySearch(user, source);
    const own = inQuickSearchOrder(this.records.listSources()).filter(
      (source) => mayAsk(source) && (source.isEnabled?.() ?? true),
    );
    const ofAddons = this.records
      .listAddonSources()
      .flatMap(({ key, sources }) =>
        sources.filter((source) => source.type.startsWith(`${key}.`) && !!source.page && mayAsk(source)),
      );

    if (ofAddons.length === 0) return own;

    const pages = await this.addonPages.listFor(user);

    return [...own, ...ofAddons.filter((source) => pages.has(`${source.area}:${source.page}`))];
  }

  private async searchSource(
    source: HostQuickSearchSource,
    user: QuickSearchUser,
    query: string,
    lookups: Lookups,
  ): Promise<RankedHit[]> {
    const ids = await this.findCandidateIds(source, query, lookups);
    const rows = await this.rows.listRows(source, visibleFields(source, user), query, { userId: user.userId, ids });

    return rows.flatMap((row) => toHits(source, row));
  }

  /** Ids the index proposes, or null when the database has to look for the text itself (index off, down or empty). */
  private async findCandidateIds(
    { index }: HostQuickSearchSource,
    query: string,
    lookups: Lookups,
  ): Promise<string[] | null> {
    if (!index) return null;

    const key = `${index.entityType}:${index.fields.join()}`;
    const lookup = lookups.get(key) ?? this.searchInIndex(index.entityType, index.fields, query);

    lookups.set(key, lookup);

    const ids = (await lookup)?.ids ?? [];

    return ids.length > 0 ? ids : null;
  }

  private async searchInIndex(entityType: string, fields: readonly string[], query: string): Promise<SearchIdsLookup> {
    try {
      return await this.searchIndex.searchIds(entityType, query, {
        tenantId: getRequiredTenantId(),
        limit: INDEX_CANDIDATES,
        fields,
      });
    } catch (error) {
      this.logger.warn(`Search index not available for ${entityType}: ${(error as Error).message}`);

      return null;
    }
  }
}
