import { signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap, tap, type Observable } from 'rxjs';

import { CATALOG_SEARCH_DELAY_MS } from '../../constants/editor.constants';
import type { CatalogOption } from '../../types/editor.types';

/**
 * Search in a catalog for several fields of the editor. Only one of them is used at a time, so they share the
 * request and what it found.
 */
export abstract class CatalogSearchStore<Item, Field extends string = string> {
  private readonly requests$ = new Subject<string>();
  private readonly found = signal<readonly Item[]>([]);
  private readonly loading = signal(false);
  private readonly activeField = signal<Field | null>(null);
  private readonly queries = signal<Readonly<Record<string, string>>>({});
  private readonly openFields = signal<ReadonlySet<Field>>(new Set());

  constructor() {
    this.requests$
      .pipe(
        debounceTime(CATALOG_SEARCH_DELAY_MS),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((term) => (term ? this.searchCatalog(term) : of([]))),
        takeUntilDestroyed(),
      )
      .subscribe((items) => {
        this.keepItems(items);
        this.found.set(items);
        this.loading.set(false);

        const field = this.activeField();

        if (field) this.setOpen(field, this.queryOf(field).trim().length > 0);
      });
  }

  queryOf(field: Field): string {
    return this.queries()[field] ?? '';
  }

  isOpen(field: Field): boolean {
    return this.openFields().has(field);
  }

  isLoading(field: Field): boolean {
    return this.loading() && this.activeField() === field;
  }

  /** What was found and can still be chosen in this field. */
  listSuggestions(field: Field): readonly Item[] {
    return this.filterFor(field, this.found());
  }

  search(field: Field, query: string): void {
    const term = query.trim();

    this.queries.update((queries) => ({ ...queries, [field]: query }));
    this.activeField.set(field);
    this.openFields.set(new Set());
    this.loading.set(term.length > 0);
    this.found.set([]);
    this.requests$.next(term);
  }

  /** Opens the list of a field, as long as there is something to choose. */
  setOpen(field: Field, open: boolean): void {
    const fields = new Set(this.openFields());

    if (open && this.listSuggestions(field).length > 0) fields.add(field);
    else fields.delete(field);

    this.openFields.set(fields);
  }

  clear(field: Field): void {
    this.queries.update((queries) => ({ ...queries, [field]: '' }));
    this.setOpen(field, false);

    if (this.activeField() === field) this.activeField.set(null);

    this.found.set([]);
    this.loading.set(false);
  }

  /** How a list shows an entry. */
  abstract describe(item: Item): CatalogOption;

  protected abstract searchCatalog(term: string): Observable<readonly Item[]>;
  /** Found entries are needed again later, for example for their names. */
  protected abstract keepItems(items: readonly Item[]): void;
  protected abstract filterFor(field: Field, items: readonly Item[]): readonly Item[];
}
