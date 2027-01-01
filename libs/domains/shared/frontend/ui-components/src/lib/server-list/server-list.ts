import { computed, DestroyRef, inject, signal, untracked } from '@angular/core';
import type { Observable, Subscription } from 'rxjs';

import { type FpcBulkResult, fpcRunBulk } from '../data-table/data-table.bulk';
import type { FpcTableSort } from '../data-table/data-table.model';
import type { FpcFilterValues } from '../list-toolbar/list-query-state';

import { type FpcPageQuery, fpcServerPaging, type FpcServerPagingOptions } from './server-paging';

/** One page as the server is asked for it. */
export interface FpcListRequest<F extends FpcFilterValues = FpcFilterValues> {
  search?: string;
  limit: number;
  offset: number;
  filters: F;
  sort: FpcTableSort | null;
}

export interface FpcCountedPage<T> {
  items: readonly T[];
  total: number;
}

export interface FpcServerListOptions<T, F extends FpcFilterValues> extends FpcServerPagingOptions<F> {
  /**
   * Loads one page. Servers that do not count return only the rows: they are asked for one row more than fits, which
   * shows if there is a next page.
   */
  fetch: (request: FpcListRequest<F>) => Observable<readonly T[] | FpcCountedPage<T>>;
  /** The server counts (`{ items, total }`). */
  counted?: boolean;
  /** Id of a row for the selection. Default: its `id`. */
  rowId?: (row: T) => string;
  errorMessage?: (error: unknown) => string;
}

/** Readable message of a failed request: message of the server, list of wrong fields, or the text of the HTTP error. */
export function fpcRequestErrorMessage(error: unknown): string {
  const failure = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = failure?.error?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || failure?.message || 'Request failed';
}

/**
 * Everything a list page needs besides its columns: rows of the current page, filters with drawer and address, search,
 * selection, bulk actions and refresh. Call it in an injection context and connect it to `fpc-data-table`:
 *
 * ```ts
 * readonly filtersOpen = signal(false);
 * readonly list = fpcServerList({
 *   fetch: ({ search, limit, offset, filters }) => this.service.list({ search, limit, offset, ...filters }),
 *   fields: { status: signal<string>('') },
 *   filtersOpen: this.filtersOpen,
 *   url: '',
 * });
 * ```
 *
 * Only the answer to the latest request counts. If the current page is empty after rows were deleted, the page before it
 * is shown.
 */
export function fpcServerList<T, F extends FpcFilterValues = FpcFilterValues>(options: FpcServerListOptions<T, F>) {
  const rows = signal<readonly T[]>([]);
  const total = signal<number | null>(null);
  const hasNext = signal(false);
  const loading = signal(false);
  const error = signal<string | null>(null);
  const selectedIds = signal<readonly string[]>([]);
  const busy = signal(false);
  const rowId = options.rowId ?? ((row: T) => (row as { id: string }).id);
  const errorMessage = options.errorMessage ?? fpcRequestErrorMessage;
  let request: Subscription | undefined;

  inject(DestroyRef).onDestroy(() => request?.unsubscribe());

  const load = (query: FpcPageQuery): void => {
    request?.unsubscribe();
    loading.set(true);
    request = options
      .fetch({
        search: query.search,
        limit: options.counted ? query.pageSize : query.pageSize + 1,
        offset: (query.page - 1) * query.pageSize,
        filters: untracked(paging.query.applied),
        sort: options.sort ? untracked(options.sort) : null,
      })
      .subscribe({
        next: (answer) => {
          const counted = 'total' in answer ? (answer as FpcCountedPage<T>) : null;
          const items = counted ? counted.items : (answer as readonly T[]);

          if (items.length === 0 && query.page > 1) {
            loading.set(false);
            paging.page.set(query.page - 1);

            return;
          }

          rows.set(items.slice(0, query.pageSize));
          total.set(counted?.total ?? null);
          hasNext.set(counted ? query.page * query.pageSize < counted.total : items.length > query.pageSize);
          error.set(null);
          loading.set(false);
        },
        error: (failure: unknown) => {
          error.set(errorMessage(failure));
          loading.set(false);
        },
      });
  };
  const paging = fpcServerPaging<F>(load, options);

  return {
    ...paging,
    rows: rows.asReadonly(),
    /** `null` if the server does not count. */
    total: total.asReadonly(),
    hasNext: hasNext.asReadonly(),
    loading: loading.asReadonly(),
    error: error.asReadonly(),
    selectedIds,
    /** Selected rows of the current page. */
    selectedRows: computed(() => {
      const ids = new Set(selectedIds());

      return rows().filter((row) => ids.has(rowId(row)));
    }),
    /** A bulk action is running. */
    busy: busy.asReadonly(),
    /**
     * Runs the same call for every row and loads the page again. Rows that failed or were not allowed stay selected, so
     * that the person can try again. `null` if there is nothing to do or an action is still running.
     */
    runBulk: async (run: (row: T) => Promise<unknown>, items: readonly T[]): Promise<FpcBulkResult<T> | null> => {
      if (items.length === 0 || untracked(busy)) return null;

      busy.set(true);

      try {
        const result = await fpcRunBulk(items, run);

        selectedIds.set([...result.failed, ...result.denied].map(rowId));
        paging.reload();

        return result;
      } finally {
        busy.set(false);
      }
    },
  };
}
