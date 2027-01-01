export {
  type FpcPageQuery as DbPageQuery,
  fpcServerPaging as dbServerPaging,
  type FpcServerPagingOptions as DbServerPagingOptions,
} from '@forepath/shared/frontend/ui-components';

/**
 * Pager total for a server-paged list whose API returns a page without a count (D4 "x–y of N"): the summary count
 * is exact while no search is applied; with a search the pager falls back to `hasNext`.
 */
export function dbPagerTotal(search: string | null | undefined, count: number | null | undefined): number | null {
  if (search?.trim() || count == null || !Number.isFinite(count)) {
    return null;
  }

  return count;
}
