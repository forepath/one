import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type { AdminDocumentLinkType } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, of, skip, switchMap, tap } from 'rxjs';

import { LinkTargetSearchService, type LinkTargetOption } from './link-target-search.service';

/**
 * Typeahead for the object of a document link (same pattern as the supplier select): searches the type's admin list
 * endpoint, shows the pick as a chip and emits its id. Child types (tickets, contracts, references) search within
 * `parentId` and stay disabled without it.
 */
@Component({
  selector: 'framework-document-link-target-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcTypeaheadSelectComponent],
  templateUrl: './link-target-select.component.html',
  styleUrl: './link-target-select.component.scss',
})
export class LinkTargetSelectComponent {
  readonly linkType = input.required<AdminDocumentLinkType>();
  /** Parent scope of child types (project, supplier or customer account id); null disables the search. */
  readonly parentId = input<string | null>(null);
  readonly requiresParent = input(false);
  readonly disabled = input(false);
  readonly required = input(false);
  readonly inputId = input('documentLinkTarget');
  readonly placeholder = input($localize`:@@featureDocumentsAdmin-linkTargetPlaceholder:Search by number or name`);
  readonly suggestionLimit = input(20);

  readonly selectedId = model<string>('');
  /** The picked option (null when cleared), for callers that need more than the id. */
  readonly optionChange = output<LinkTargetOption | null>();

  private readonly searchService = inject(LinkTargetSearchService);
  private readonly destroyRef = inject(DestroyRef);

  readonly searchQuery = signal('');
  readonly suggestionsOpen = signal(false);
  readonly results = signal<LinkTargetOption[]>([]);
  readonly loading = signal(false);
  readonly selected = signal<LinkTargetOption | null>(null);
  readonly inactive = computed(() => this.disabled() || (this.requiresParent() && !this.parentId()));

  readonly clearLabel = $localize`:@@featureDocumentsAdmin-linkTargetClear:Clear selection`;

  constructor() {
    combineLatest([toObservable(this.searchQuery), toObservable(this.linkType), toObservable(this.parentId)])
      .pipe(
        skip(1),
        debounceTime(300),
        distinctUntilChanged((a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]),
        tap(() => this.loading.set(true)),
        switchMap(([query, type, parentId]) => {
          if (!query.trim() || (this.requiresParent() && !parentId)) return of([] as LinkTargetOption[]);

          return this.searchService
            .search(type, query, parentId, this.suggestionLimit())
            .pipe(catchError(() => of([] as LinkTargetOption[])));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((options) => {
        this.results.set(options);
        this.loading.set(false);
      });

    // A new type or parent scope invalidates the pick.
    effect(() => {
      this.linkType();
      this.parentId();
      untracked(() => {
        if (this.selected()) this.clearSelection();
        else this.reset();
      });
    });
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    const hasTerm = value.trim().length > 0;

    this.suggestionsOpen.set(hasTerm);
    this.loading.set(hasTerm);
    this.results.set([]);
  }

  pick(option: LinkTargetOption, event: Event): void {
    event.preventDefault();
    this.selected.set(option);
    this.selectedId.set(option.id);
    this.optionChange.emit(option);
    this.reset();
  }

  clearSelection(): void {
    this.selected.set(null);
    this.selectedId.set('');
    this.optionChange.emit(null);
    this.reset();
  }

  reset(): void {
    this.searchQuery.set('');
    this.results.set([]);
    this.suggestionsOpen.set(false);
    this.loading.set(false);
  }
}
