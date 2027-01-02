import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FpcFormTextDirective, FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, map, of, Subject, switchMap } from 'rxjs';

import type { ReferenceComboboxLoader, ReferenceComboboxOption } from '../types/reference-combobox.types';
import {
  filterReferenceOptions,
  isReferenceAccessDenied,
  mergeReferenceOptions,
} from '../utils/reference-options.utils';

type LoadResult = { options: readonly ReferenceComboboxOption[]; denied: boolean };

/**
 * Reference typeahead for Agenstra name / id fields (2026-10-29): a free-text combobox over `fpc-typeahead-select`.
 * Typing writes the value right away (a name the list doesn't show can still be entered); focus lists what the caller
 * may see, typing filters on the client. Suggestions come from `options` (an already loaded list) or a `loader`
 * (one scoped API call on the first open). A 401 / 403 from the loader (or `denied`) keeps the menu closed and shows
 * a hint instead of an error.
 */
@Component({
  selector: 'agenstra-reference-combobox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormTextDirective, FpcTypeaheadSelectComponent],
  host: { class: 'agenstra-reference-combobox d-block' },
  templateUrl: './reference-combobox.component.html',
})
export class ReferenceComboboxComponent {
  /** The stored value (free text). */
  readonly value = model<string>('');
  /** An already loaded list (filtered on the client); listed before the loader's results. */
  readonly options = input<readonly ReferenceComboboxOption[] | null>(null);
  /** A scoped list call, asked on the first open (and again when the loader changes). */
  readonly loader = input<ReferenceComboboxLoader | null>(null);
  /** External loading state (for `options`). */
  readonly loading = input(false);
  /** External "may not list" state (for `options`). */
  readonly denied = input(false);
  readonly inputId = input('agenstraReferenceCombobox');
  readonly placeholder = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly disabled = input(false);
  readonly required = input(false);
  readonly monospace = input(false);
  readonly suggestionLimit = input(20);
  readonly emptyText = input($localize`:@@featureReferenceCombobox-empty:Nothing found.`);
  readonly deniedHint = input<string | null>(null);

  /** Enter in the input (e.g. submit the manual branch switch). */
  readonly enter = output<void>();

  readonly typeAnywayLabel = $localize`:@@featureReferenceCombobox-typeAnyway:You can still type a value.`;
  readonly deniedLabel = $localize`:@@featureReferenceCombobox-denied:You can't list these here. Type the value.`;

  readonly open = signal(false);
  private readonly filterTerm = signal('');
  private readonly loaded = signal<readonly ReferenceComboboxOption[] | null>(null);
  private readonly loaderBusy = signal(false);
  private readonly loaderDenied = signal(false);
  private readonly loads = new Subject<ReferenceComboboxLoader>();
  private typing = false;
  private readonly shell = viewChild(FpcTypeaheadSelectComponent);

  readonly busy = computed(() => this.loading() || this.loaderBusy());
  readonly isDenied = computed(() => this.denied() || this.loaderDenied());
  readonly visibleOptions = computed(() =>
    filterReferenceOptions(
      mergeReferenceOptions(this.options() ?? [], this.loader() ? (this.loaded() ?? []) : []),
      this.filterTerm(),
      this.suggestionLimit(),
    ),
  );

  constructor() {
    // A new loader (other scope, e.g. another repository) forgets the previous list.
    effect(() => {
      this.loader();
      untracked(() => {
        this.loaded.set(null);
        this.loaderDenied.set(false);
        this.loaderBusy.set(false);
      });
    });

    this.loads
      .pipe(
        switchMap((loader) =>
          loader().pipe(
            map((options): LoadResult => ({ options, denied: false })),
            catchError((error: unknown) => of<LoadResult>({ options: [], denied: isReferenceAccessDenied(error) })),
          ),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(({ options, denied }) => {
        this.loaderBusy.set(false);
        this.loaded.set(options);
        this.loaderDenied.set(denied);

        if (denied) {
          this.open.set(false);
          this.shell()?.open.set(false);
        }
      });
  }

  setOpen(open: boolean): void {
    // Denied, or nothing to list yet (no list, no loader, e.g. before the first save): a plain input.
    if (open && (this.isDenied() || (!this.loader() && this.options() === null))) {
      // The shell opened itself (focus / typing): close it again, our `open` never became true.
      this.shell()?.open.set(false);

      return;
    }

    const opening = open && !this.open();

    this.open.set(open);

    if (!opening) {
      return;
    }

    // Focus lists everything (the stored value doesn't filter); typing opens it too and keeps its own filter.
    if (!this.typing) {
      this.filterTerm.set('');
    }

    const loader = this.loader();

    if (loader && this.loaded() === null && !this.loaderBusy()) {
      this.loaderBusy.set(true);
      this.loads.next(loader);
    }
  }

  type(text: string): void {
    this.typing = true;
    queueMicrotask(() => (this.typing = false));
    this.value.set(text);
    this.filterTerm.set(text);
  }

  pick(option: ReferenceComboboxOption, event: Event): void {
    event.preventDefault();
    this.value.set(option.value);
    this.filterTerm.set('');
    this.open.set(false);
  }
}
