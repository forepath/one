import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  TemplateRef,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, debounce, type Observable, of, skip, switchMap, timer } from 'rxjs';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcTypeaheadSelectComponent } from '../typeahead-select/typeahead-select.component';

import type { FpcRecordSource } from './record-select.types';

/** Own content of a suggestion: `<ng-template fpcRecordOption let-record>…</ng-template>`. */
@Directive({ selector: 'ng-template[fpcRecordOption]', standalone: true })
export class FpcRecordOptionDirective {
  readonly template = inject(TemplateRef);
}

/** Own content of the chosen record: `<ng-template fpcRecordChip let-record>…</ng-template>`. */
@Directive({ selector: 'ng-template[fpcRecordChip]', standalone: true })
export class FpcRecordChipDirective {
  readonly template = inject(TemplateRef);
}

/**
 * Selection of one record, such as a customer or a workspace. Typing searches, the chosen record replaces the field as
 * a chip. The source says where the records come from, so a select for one kind of record is only a few lines.
 */
@Component({
  selector: 'fpc-record-select',
  standalone: true,
  imports: [FpcBadgeComponent, FpcTypeaheadSelectComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-record-select' },
  templateUrl: './record-select.component.html',
  styleUrl: './record-select.component.scss',
})
export class FpcRecordSelectComponent<T = unknown> {
  readonly source = input.required<FpcRecordSource<T>>();
  /** Id of the chosen record. */
  readonly value = model<string | null>(null);
  /** Records that the page has already loaded. The chosen one is looked up here first. */
  readonly known = input<readonly T[]>([]);
  readonly inputId = input.required<string>();
  readonly placeholder = input<string | null>('Search');
  readonly clearLabel = input('Clear selection');
  /** Shown if the search finds nothing. */
  readonly emptyText = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly openOnFocus = input(false, { transform: booleanAttribute });
  readonly debounceMs = input(300);

  /** The record a person has picked, or `null` after they have removed it. */
  readonly picked = output<T | null>();
  /** The search has failed. The select then shows no records, a page may say why. */
  readonly failed = output<unknown>();

  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly loading = signal(false);
  protected readonly results = signal<readonly T[]>([]);
  protected readonly activeIndex = signal(-1);
  protected readonly optionTemplate = contentChild(FpcRecordOptionDirective);
  protected readonly chipTemplate = contentChild(FpcRecordChipDirective);
  private readonly lastChosen = signal<T | null>(null);

  protected readonly term = computed(() => this.query().trim());
  protected readonly selected = computed((): T | null => {
    const id = this.value();

    if (!id) return null;

    const isChosen = (record: T): boolean => this.source().id(record) === id;
    const last = this.lastChosen();

    return this.known().find(isChosen) ?? (last !== null && isChosen(last) ? last : null);
  });
  protected readonly activeOptionId = computed(() =>
    this.open() && this.results()[this.activeIndex()] !== undefined ? this.optionId(this.activeIndex()) : null,
  );

  constructor() {
    toObservable(this.query)
      .pipe(
        skip(1),
        debounce(() => timer(this.debounceMs())),
        switchMap((query) => this.search(query.trim())),
        takeUntilDestroyed(),
      )
      .subscribe((records) => {
        this.results.set(records);
        this.activeIndex.set(-1);
        this.loading.set(false);
      });

    effect((onCleanup) => {
      const id = this.value();
      const load = this.source().load;

      if (!id || !load || untracked(this.selected)) return;

      const subscription = load(id)
        .pipe(catchError(() => of(null)))
        .subscribe((record) => {
          if (record) this.lastChosen.set(record);
        });

      onCleanup(() => subscription.unsubscribe());
    });
  }

  /** Empties the search, the chosen record stays. */
  reset(): void {
    this.query.set('');
    this.results.set([]);
    this.open.set(false);
    this.loading.set(false);
    this.activeIndex.set(-1);
  }

  protected onQuery(query: string): void {
    const hasTerm = query.trim().length > 0;

    this.query.set(query);
    this.results.set([]);
    this.activeIndex.set(-1);
    this.loading.set(hasTerm);
    this.open.set(hasTerm || this.openOnFocus());
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.results().length;

    if (!this.open() || count === 0) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const index = this.activeIndex();

      event.preventDefault();
      this.activeIndex.set(index < 0 && step < 0 ? count - 1 : (index + step + count) % count);
    } else if (event.key === 'Enter' && this.activeIndex() >= 0) {
      this.pick(this.results()[this.activeIndex()], event);
    }
  }

  protected pick(record: T, event: Event): void {
    // The field would lose the focus, and Enter would send the form
    event.preventDefault();
    this.lastChosen.set(record);
    this.value.set(this.source().id(record));
    this.reset();
    this.picked.emit(record);
  }

  protected clear(): void {
    this.lastChosen.set(null);
    this.value.set(null);
    this.reset();
    this.picked.emit(null);
  }

  protected optionId(index: number): string {
    return `${this.inputId()}-option-${index}`;
  }

  private search(term: string): Observable<readonly T[]> {
    if (!term) return of([]);

    return this.source()
      .search(term)
      .pipe(
        catchError((error: unknown) => {
          this.failed.emit(error);

          return of([]);
        }),
      );
  }
}
