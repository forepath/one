import type { Logger } from '@nestjs/common';

import { MAX_LIST_SEARCH_LENGTH } from './constants/search.constants';
import type { SearchIdsParams, SearchIdsResult, SearchIndexApi } from './search-records.interface';

export interface SearchTermCondition {
  condition: string;
  parameters: { agenstraSearchTerm: string };
}

export function sanitizeListSearch(search: string | undefined): string | undefined {
  if (!search || typeof search !== 'string') {
    return undefined;
  }

  const trimmed = search.trim();

  if (trimmed.length === 0) {
    return undefined;
  }

  return trimmed.length > MAX_LIST_SEARCH_LENGTH ? trimmed.slice(0, MAX_LIST_SEARCH_LENGTH) : trimmed;
}

export function escapeIlikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/** Condition for `andWhere` of a query when the search index cannot answer. `columns` are never texts of users. */
export function buildSearchTermCondition(
  columns: readonly string[],
  search: string | undefined,
): SearchTermCondition | null {
  const sanitized = sanitizeListSearch(search);

  if (!sanitized || columns.length === 0) {
    return null;
  }

  return {
    condition: `(${columns.map((column) => `${column} ILIKE :agenstraSearchTerm`).join(' OR ')})`,
    parameters: { agenstraSearchTerm: `%${escapeIlikePattern(sanitized)}%` },
  };
}

/** Ids of the records that match. `null` when the search index is off or does not answer. */
export async function findSearchIds(
  searchIndex: Pick<SearchIndexApi, 'isEnabled' | 'searchIds'> | undefined,
  params: Omit<SearchIdsParams, 'query'> & { query: string | undefined },
  logger?: Pick<Logger, 'warn'>,
): Promise<SearchIdsResult | null> {
  const sanitized = sanitizeListSearch(params.query);

  if (!sanitized || !searchIndex?.isEnabled()) {
    return null;
  }

  try {
    return await searchIndex.searchIds({ ...params, query: sanitized });
  } catch (error) {
    logger?.warn(`OpenSearch ${params.entityType} lookup failed, falling back to ILIKE: ${(error as Error).message}`);

    return null;
  }
}

/**
 * Loads the records in the order of the search. `null` when the database has to be searched instead: the index can miss
 * records, so nothing found there is no answer. A page after the last one stays empty.
 */
export async function hydrateBySearchIds<T>(
  lookup: SearchIdsResult | null,
  load: (ids: string[]) => Promise<T[]>,
  idOf: (item: T) => string,
): Promise<{ items: T[]; total: number } | null> {
  if (!lookup || (lookup.ids.length === 0 && lookup.total === 0)) {
    return null;
  }

  if (lookup.ids.length === 0) {
    return { items: [], total: lookup.total };
  }

  const byId = new Map((await load(lookup.ids)).map((item) => [idOf(item), item]));
  const items = lookup.ids.map((id) => byId.get(id)).filter((item): item is T & NonNullable<unknown> => item != null);

  return { items, total: lookup.total };
}
