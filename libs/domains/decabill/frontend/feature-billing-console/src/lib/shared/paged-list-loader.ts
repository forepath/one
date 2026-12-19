import { DestroyRef, inject, signal } from '@angular/core';
import type { Observable, Subscription } from 'rxjs';

import { dbServerPaging, type DbPageQuery, type DbServerPagingOptions } from './server-paging';

/** One page request of a list API without totals (`limit` is one more than the page size to detect a next page). */
export interface DbPageRequest {
  search?: string;
  limit: number;
  offset: number;
}

/** Readable message of a failed list request (Nest error body, validation message list, or the HTTP error text). */
export function dbPagedListErrorMessage(error: unknown): string {
  const failure = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = failure?.error?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || failure?.message || 'Request failed';
}

/**
 * Server-paged rows of an `fpc-data-table` (`paging="server"`, `[hasNext]`) whose list API returns plain arrays
 * (`?limit&offset&search`, no total): loads ONLY the shown page (`limit: pageSize + 1` → `hasNext`), cancels a
 * superseded request, and falls back to the previous page when a reload finds the current page empty (after deletes).
 * Search / page / page size come from {@link dbServerPaging}. Call in an injection context.
 */
export function dbPagedList<T>(
  fetch: (request: DbPageRequest) => Observable<T[]>,
  options: DbServerPagingOptions = {},
) {
  const rows = signal<T[]>([]);
  const hasNext = signal(false);
  const loading = signal(false);
  const error = signal<string | null>(null);
  let subscription: Subscription | undefined;

  inject(DestroyRef).onDestroy(() => subscription?.unsubscribe());

  const load = (query: DbPageQuery): void => {
    subscription?.unsubscribe();
    loading.set(true);
    subscription = fetch({
      search: query.search,
      limit: query.pageSize + 1,
      offset: (query.page - 1) * query.pageSize,
    }).subscribe({
      next: (items) => {
        // The current page became empty (e.g. its last rows were deleted): go back one page (that reloads).
        if (items.length === 0 && query.page > 1) {
          loading.set(false);
          paging.page.set(query.page - 1);

          return;
        }

        rows.set(items.slice(0, query.pageSize));
        hasNext.set(items.length > query.pageSize);
        error.set(null);
        loading.set(false);
      },
      error: (failure: unknown) => {
        error.set(dbPagedListErrorMessage(failure));
        loading.set(false);
      },
    });
  };
  const paging = dbServerPaging(load, options);

  return {
    ...paging,
    rows: rows.asReadonly(),
    hasNext: hasNext.asReadonly(),
    loading: loading.asReadonly(),
    error: error.asReadonly(),
  };
}
