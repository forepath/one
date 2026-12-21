import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { Subject, catchError, debounceTime, of, switchMap, type Observable } from 'rxjs';

export interface ProfileRelatedPage<T> {
  items: readonly T[];
  total: number;
}

export interface ProfileRelatedQuery {
  limit: number;
  offset: number;
  search?: string;
}

/** Link to the full list page, pre-filtered on the profile (`/administration/billing?f=user=…`). */
export interface ProfileRelatedListLink {
  url: string;
  label: string;
}

/**
 * Records that belong to one profile (time entries, trips, lendings …): a compact, server-paged table whose rows link
 * to the record, with optional row actions (`rowMenu` / `rowAction`) and toolbar content (`[fpcDataTableToolbar]`,
 * e.g. a create button). The host calls `reload()` after a mutation.
 */
@Component({
  selector: 'framework-profile-related-list',
  standalone: true,
  imports: [RouterLink, FpcDataTableComponent, FpcEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-related-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class ProfileRelatedListComponent<T> {
  readonly ariaLabel = input.required<string>();
  readonly columns = input.required<readonly FpcTableColumn<T>[]>();
  readonly load = input.required<(query: ProfileRelatedQuery) => Observable<ProfileRelatedPage<T>>>();
  readonly rowLink = input<((row: T) => string | null) | null>(null);
  readonly rowId = input<(row: T) => string>((row) => String((row as { id?: unknown }).id ?? ''));
  readonly openInList = input<ProfileRelatedListLink | null>(null);
  readonly searchable = input(true);
  readonly emptyIcon = input('inbox');
  readonly emptyMessage = input($localize`:@@featureProfileDetail-relatedEmpty:Nothing recorded for this profile yet.`);
  readonly persistKey = input<string | null>(null);
  /** Row actions (same items as the record's global list); chosen items are emitted through `rowAction`. */
  readonly rowMenu = input<((row: T) => readonly FpcMenuItem[]) | null>(null);
  readonly rowAction = output<{ row: T; action: string }>();

  readonly rows = signal<readonly T[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly query = signal('');

  private readonly requests = new Subject<ProfileRelatedQuery>();
  private readonly loadError = $localize`:@@featureProfileDetail-relatedError:The list could not be loaded.`;

  constructor() {
    this.requests
      .pipe(
        debounceTime(150),
        switchMap((request) => {
          this.loading.set(true);
          this.error.set(null);

          return this.load()(request).pipe(
            catchError(() => {
              this.error.set(this.loadError);

              return of({ items: [] as readonly T[], total: 0 });
            }),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        this.rows.set(result.items);
        this.total.set(result.total);
        this.loading.set(false);
      });

    effect(() => {
      const page = this.page();
      const pageSize = this.pageSize();
      const search = this.query().trim();

      this.load();
      untracked(() =>
        this.requests.next({ limit: pageSize, offset: (page - 1) * pageSize, search: search || undefined }),
      );
    });
  }

  reload(): void {
    const pageSize = this.pageSize();

    this.requests.next({
      limit: pageSize,
      offset: (this.page() - 1) * pageSize,
      search: this.query().trim() || undefined,
    });
  }

  /** Query parameters of an app-internal URL (`/path?a=1&b=2`) for `routerLink` + `queryParams`. */
  queryParamsOf(url: string): Record<string, string> {
    const query = url.split('?')[1] ?? '';

    return Object.fromEntries(new URLSearchParams(query).entries());
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.page.set(1);
  }
}
