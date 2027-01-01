import { effect, type Signal, signal, untracked, type WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import type { FpcTableSort } from '../data-table/data-table.model';
import { fpcListQueryState, type FpcFilterValues, type FpcListQueryState } from '../list-toolbar/list-query-state';
import { FPC_DEFAULT_PAGE_SIZE } from '../pager/pager.component';

/** What a list that is paged by the server asks for. */
export interface FpcPageQuery {
  search?: string;
  page: number;
  pageSize: number;
}

export interface FpcServerPagingOptions<F extends FpcFilterValues = FpcFilterValues> {
  /** Filters with their defaults. Name the type (`signal<string>('')`), else `fetch` does not know it. They come back as `query` for the filter drawer, and are kept in the address. */
  fields?: { [K in keyof F]: WritableSignal<F[K]> };
  /** Filters that count as one, such as the start and end of a period: `{ from: 'period', to: 'period' }`. */
  countAs?: Partial<Record<keyof F, string>>;
  /** Other values the list depends on, such as the tenant. A change starts on page 1. */
  filters?: () => unknown;
  sort?: WritableSignal<FpcTableSort | null>;
  /** Opening the drawer shows the applied filters again. */
  filtersOpen?: Signal<boolean>;
  debounceMs?: number;
  /**
   * Keeps search, filters, page and page size in the address. The text stands before the keys, so that several lists
   * on one page do not disturb each other (`'hist-'` gives `hist-q`, `hist-p`, `hist-n`). Leave it out for lists in
   * dialogs.
   */
  url?: string;
}

/**
 * State of a table with `paging="server"`: search, page and page size, and an effect that calls `load` whenever one of
 * them or a filter changes. Typing in the search waits a moment. Call it in an injection context.
 */
export function fpcServerPaging<F extends FpcFilterValues = FpcFilterValues>(
  load: (query: FpcPageQuery) => void,
  options: FpcServerPagingOptions<F> = {},
) {
  const search = signal('');
  const page = signal(1);
  const pageSize = signal(FPC_DEFAULT_PAGE_SIZE);
  const prefix = options.url;
  // Takes the values of the address at once, before the first load.
  const query: FpcListQueryState<F> = fpcListQueryState<F>({
    filters: options.fields ?? ({} as { [K in keyof F]: WritableSignal<F[K]> }),
    search,
    page,
    pageSize,
    sort: options.sort,
    open: options.filtersOpen,
    countAs: options.countAs,
    url:
      prefix === undefined
        ? false
        : {
            search: `${prefix}q`,
            page: `${prefix}p`,
            pageSize: `${prefix}n`,
            filters: `${prefix}pf`,
            sort: `${prefix}s`,
          },
  });
  const debounced = toSignal(
    toObservable(search).pipe(debounceTime(options.debounceMs ?? 300), distinctUntilChanged()),
    { initialValue: untracked(search) },
  );
  const current = (): FpcPageQuery => ({
    search: debounced().trim() || undefined,
    page: page(),
    pageSize: pageSize(),
  });
  let lastFilters: string | undefined;

  effect(() => {
    const next = current();
    const filters = JSON.stringify([query.applied(), options.filters?.() ?? null, options.sort?.() ?? null]);
    const filtersChanged = lastFilters !== undefined && filters !== lastFilters;

    lastFilters = filters;

    // A new filter starts on page 1 (the page change runs this effect again).
    if (filtersChanged && next.page !== 1) {
      untracked(() => page.set(1));

      return;
    }

    untracked(() => load(next));
  });

  return {
    search,
    page,
    pageSize,
    query,
    /** Loads the current page again, such as after an action. */
    reload: () => load(untracked(current)),
  };
}
