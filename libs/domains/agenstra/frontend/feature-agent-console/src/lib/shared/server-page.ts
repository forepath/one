import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FPC_DEFAULT_PAGE_SIZE } from '@forepath/shared/frontend/ui-components';
import { debounceTime, distinctUntilChanged, type Observable, type Subscription } from 'rxjs';

/** What a server-paged table asks its list API for (one page plus one look-ahead row for `hasNext`). */
export interface AgPageQuery {
  search?: string;
  limit: number;
  offset: number;
}

export interface AgServerPageOptions {
  debounceMs?: number;
}

function agListErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    return error.error?.message ?? error.message ?? String(error.status);
  }

  if (error instanceof Error) {
    return error.message;
  }

  return typeof error === 'string' ? error : 'An unexpected error occurred';
}

/**
 * Server paging of one `fpc-data-table` (`paging="server"`) over a list API that returns arrays without totals:
 * loads ONLY the shown page (`limit: pageSize + 1`, `offset: (page - 1) * pageSize`, debounced `search`), keeps the
 * first `pageSize` rows and derives `hasNext` from the look-ahead row. `reload()` refreshes the current page after a
 * row / bulk action; a page that became empty falls back to the previous one. Call in an injection context.
 */
export function agServerPage<T>(fetch: (query: AgPageQuery) => Observable<T[]>, options: AgServerPageOptions = {}) {
  const search = signal('');
  const page = signal(1);
  const pageSize = signal(FPC_DEFAULT_PAGE_SIZE);
  const rows = signal<T[]>([]);
  const hasNext = signal(false);
  const loading = signal(false);
  const error = signal<string | null>(null);
  const debounced = toSignal(
    toObservable(search).pipe(debounceTime(options.debounceMs ?? 300), distinctUntilChanged()),
    { initialValue: untracked(search) },
  );
  let request: Subscription | undefined;

  inject(DestroyRef).onDestroy(() => request?.unsubscribe());

  const load = (pageNo: number, size: number, term: string): void => {
    request?.unsubscribe();
    loading.set(true);
    request = fetch({ search: term.trim() || undefined, limit: size + 1, offset: (pageNo - 1) * size }).subscribe({
      next: (result) => {
        // The last row(s) of this page were removed: show the previous page (the page change reloads).
        if (result.length === 0 && pageNo > 1) {
          page.set(pageNo - 1);

          return;
        }

        rows.set(result.slice(0, size));
        hasNext.set(result.length > size);
        error.set(null);
        loading.set(false);
      },
      error: (err: unknown) => {
        error.set(agListErrorMessage(err));
        loading.set(false);
      },
    });
  };

  effect(() => {
    const pageNo = page();
    const size = pageSize();
    const term = debounced();

    untracked(() => load(pageNo, size, term));
  });

  return {
    search,
    page,
    pageSize,
    rows: rows.asReadonly(),
    hasNext: hasNext.asReadonly(),
    loading: loading.asReadonly(),
    error: error.asReadonly(),
    /** Reloads the current page (after create / update / delete / bulk actions). */
    reload: (): void => untracked(() => load(page(), pageSize(), debounced())),
    clearError: (): void => error.set(null),
  };
}

export type AgServerPage<T> = ReturnType<typeof agServerPage<T>>;
