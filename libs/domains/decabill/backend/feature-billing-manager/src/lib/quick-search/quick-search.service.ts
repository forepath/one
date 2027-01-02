import { domainToUnicode } from 'node:url';

import type { QuickSearchArea } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isAdministrativeRole } from '@forepath/identity/backend';
import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DocumentsRepository } from '../documents/repositories/documents.repository';
import { BillingSearchIndexService } from '../search/billing-search-index.service';
import type { BillingSearchEntityType, BillingSearchIdsLookup } from '../search/billing-search.types';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonNavigationService } from '../services/addon-navigation.service';
import { DatevExportConfigService } from '../services/datev-export-config.service';

import type { CoreQuickSearchSource } from './core-quick-search.types';
import { QUICK_SEARCH_SOURCES } from './quick-search.sources';
import type { QuickSearchHitDto, QuickSearchUser } from './quick-search.types';
import {
  coversScopes,
  isAddressLike,
  literalLikePattern,
  maySearch,
  normalizeQuickSearchQuery,
  quickSearchWords,
  wordForms,
} from './quick-search.utils';

export const QUICK_SEARCH_HITS_PER_GROUP = 5;
export const QUICK_SEARCH_MAX_HITS = 40;
/** Index hits considered per group; more than shown, because ids the database refuses drop out. */
const INDEX_CANDIDATES = 50;
/** Queries one search runs at a time, so a search never takes the whole connection pool. */
const PARALLEL_QUERIES = 4;
/** A burst of typing asks once which module pages the caller has. Records are always read with the caller's rights. */
const PAGES_CACHE_MS = 30_000;
const PAGES_CACHE_ENTRIES = 500;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

type RawHit = Record<
  'id' | 'title' | 'subtitle' | 'number' | 'parentId' | 'itemId' | 'swarmId' | 'section',
  string | null | undefined
> & { hitRank?: number | string };

interface RankedHit {
  /** 0: a number, name or address equals the text, 1: the title starts with it, 2: it is somewhere in the record. */
  rank: number;
  hit: QuickSearchHitDto;
}

/**
 * Finds the records the caller may open, in both parts of the console. Access is decided twice: a source the caller's
 * role or token scopes do not cover is never asked, and every hit is read from the database with tenant, owner and
 * visibility conditions. The search index only proposes ids, so stale or foreign documents cannot become hits.
 */
@Injectable()
export class QuickSearchService {
  private readonly logger = new Logger(QuickSearchService.name);
  private readonly pages = new Map<string, { until: number; pages: Promise<ReadonlySet<string>> }>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly documents: DocumentsRepository,
    private readonly searchIndex: BillingSearchIndexService,
    private readonly datevConfig: DatevExportConfigService,
    private readonly modules: AddonModuleRegistryService,
    private readonly navigation: AddonNavigationService,
  ) {}

  async search(user: QuickSearchUser, rawQuery: unknown, area?: QuickSearchArea): Promise<QuickSearchHitDto[]> {
    const query = normalizeQuickSearchQuery(rawQuery);

    if (!query) return [];

    const sources = await this.sourcesFor(user, area);
    const lookups = new Map<string, Promise<BillingSearchIdsLookup>>();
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

  private async sourcesFor(user: QuickSearchUser, area?: QuickSearchArea): Promise<CoreQuickSearchSource[]> {
    const mayAsk = (source: CoreQuickSearchSource): boolean =>
      (!area || source.area === area) && maySearch(user, source);
    const core = QUICK_SEARCH_SOURCES.filter(
      (source) => mayAsk(source) && (source.feature !== 'datev' || this.datevConfig.isEnabled()),
    );
    const contributed = this.modules
      .list()
      .flatMap((module) =>
        (module.quickSearch ?? []).filter(
          (source) => source.type.startsWith(`${module.key}.`) && !!source.page && mayAsk(source),
        ),
      );

    if (contributed.length === 0) return core;

    const pages = await this.pagesOf(user);

    return [...core, ...contributed.filter((source) => pages.has(`${source.area}:${source.page}`))];
  }

  /** Module pages the caller has in the sidebar (`<area>:<entry id>`). */
  private async pagesOf(user: QuickSearchUser): Promise<ReadonlySet<string>> {
    const isAdmin = user.isApiKeyAuth || isAdministrativeRole(user.userRole);
    const userId = user.userId ?? NIL_UUID;
    const key = [getRequiredTenantId(), userId, isAdmin].join();
    const known = this.pages.get(key);
    const now = Date.now();

    if (known && known.until > now) return await known.pages;

    if (this.pages.size >= PAGES_CACHE_ENTRIES) this.pages.clear();

    const pages = this.navigation
      .resolveForUser({ userId, isAdmin })
      .then(
        ({ customer, admin }) =>
          new Set([...customer.map(({ id }) => `customer:${id}`), ...admin.map(({ id }) => `admin:${id}`)]),
      )
      .catch((error: Error) => {
        this.logger.error(`Module pages for the quick search not available: ${error.message}`);
        this.pages.delete(key);

        return new Set<string>();
      });

    this.pages.set(key, { until: now + PAGES_CACHE_MS, pages });

    return await pages;
  }

  private async searchSource(
    source: CoreQuickSearchSource,
    user: QuickSearchUser,
    query: string,
    lookups: Map<string, Promise<BillingSearchIdsLookup>>,
  ): Promise<RankedHit[]> {
    const ids = await this.candidateIds(source, query, lookups);
    const qb = source.scoped({ dataSource: this.dataSource, documents: this.documents, userId: user.userId });
    const select = visibleFields(source, user);

    qb.select(select.id, 'id')
      .addSelect(select.title, 'title')
      .addSelect(select.subtitle ?? 'NULL', 'subtitle')
      .addSelect(select.number ?? 'NULL', 'number')
      .addSelect(select.parentId ?? 'NULL', 'parentId')
      .addSelect(select.itemId ?? 'NULL', 'itemId')
      .addSelect(select.swarmId ?? 'NULL', 'swarmId')
      .addSelect(select.section ?? 'NULL', 'section');

    if (ids && source.index) {
      qb.andWhere(`${source.index.idColumn} IN (:...quickSearchIds)`, { quickSearchIds: ids });
    } else {
      quickSearchWords(query).forEach((word, position) => {
        const columns = [...source.columns, ...(isAddressLike(word) ? (source.addresses ?? []) : [])];
        const forms = wordForms(word, source.domainNames).map((form, index) => ({
          parameter: `quickSearchWord${position}_${index}`,
          form,
        }));
        const matches = forms.flatMap(({ parameter }) => columns.map((column) => `(${column}) ILIKE :${parameter}`));

        qb.andWhere(
          `(${matches.join(' OR ')})`,
          Object.fromEntries(forms.map(({ parameter, form }) => [parameter, literalLikePattern(form)])),
        );
      });
    }

    const text = wordForms(query, source.domainNames).at(-1) ?? query;
    const equal = [...source.columns, ...(source.addresses ?? [])]
      .map((column) => `LOWER(${column}) = :quickSearchExact`)
      .join(' OR ');
    const rows = await qb
      .addSelect(`CASE WHEN ${equal} THEN 0 WHEN ${select.title} ILIKE :quickSearchStart THEN 1 ELSE 2 END`, 'hitRank')
      .orderBy('"hitRank"', 'ASC')
      .addOrderBy(source.orderBy, 'DESC')
      .setParameters({
        quickSearchExact: text.toLowerCase(),
        quickSearchStart: literalLikePattern(text, 'start'),
      })
      .limit(QUICK_SEARCH_HITS_PER_GROUP)
      .getRawMany<RawHit>();

    return rows.flatMap((row) => toHit(source, row));
  }

  /** Ids the index proposes, or null when the database has to look for the text itself (index off, down or empty). */
  private async candidateIds(
    source: CoreQuickSearchSource,
    query: string,
    lookups: Map<string, Promise<BillingSearchIdsLookup>>,
  ): Promise<string[] | null> {
    if (!source.index) return null;

    const { entityType, fields } = source.index;
    const key = `${entityType}:${fields.join()}`;
    const lookup = lookups.get(key) ?? this.lookup(entityType, fields, query);

    lookups.set(key, lookup);

    const ids = (await lookup)?.ids ?? [];

    return ids.length > 0 ? ids : null;
  }

  private async lookup(
    entityType: BillingSearchEntityType,
    fields: string[],
    query: string,
  ): Promise<BillingSearchIdsLookup> {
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

/** Hits of a token carry nothing of records its scopes do not cover, e.g. no customer name without that scope. */
function visibleFields(source: CoreQuickSearchSource, user: QuickSearchUser): CoreQuickSearchSource['select'] {
  const { select, related } = source;

  if (!related || coversScopes(user, [related.scope])) return select;

  return { ...select, ...Object.fromEntries(related.fields.map((field) => [field, undefined])) };
}

function toHit(source: CoreQuickSearchSource, row: RawHit): RankedHit[] {
  const title = row.title?.trim();

  if (!row.id || !title) return [];

  return [
    {
      rank: Number(row.hitRank ?? 2),
      hit: {
        type: source.type,
        area: source.area,
        id: row.id,
        title: (source.domainNames && domainToUnicode(title)) || title,
        subtitle: row.subtitle?.trim() || null,
        number: row.number?.trim() || null,
        parentId: row.parentId ?? null,
        itemId: row.itemId ?? null,
        swarmId: row.swarmId ?? null,
        section: (row.section as QuickSearchHitDto['section']) ?? null,
      },
    },
  ];
}
