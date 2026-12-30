import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  EnvironmentProviders,
  InjectionToken,
  TemplateRef,
  computed,
  contentChild,
  inject,
  input,
  makeEnvironmentProviders,
  output,
  signal,
} from '@angular/core';

import { FpcEmptyStateComponent } from '../empty-state/empty-state.component';
import { FpcFormCheckComponent } from '../form-check/form-check.component';
import { FpcSearchFieldComponent } from '../search-field/search-field.component';

/** One selectable entry of an {@link FpcCheckPickerComponent}. */
export interface FpcCheckPickerItem {
  /** Stable id: selection value, check id suffix and `track` key. */
  id: string;
  label: string;
  /** Second line under the label (e.g. a description). */
  hint?: string | null;
  /** Monospace line under the label (e.g. a raw scope or event type). */
  code?: string | null;
  /** Shown but not toggleable (also skipped by select-all). */
  disabled?: boolean;
  /** Only chosen on its own: select-all never checks it (it still clears it). */
  excludeFromSelectAll?: boolean;
  /** Extra text the search matches besides label, hint, code and id. */
  keywords?: string | null;
  /** Replaces the searched text (label, hint, code, keywords, id) when only some of it should match. */
  searchText?: string | null;
}

/** Context of a custom row template (`<ng-template fpcCheckPickerRow let-item let-checked="checked" ...>`). */
export interface FpcCheckPickerRowContext {
  $implicit: FpcCheckPickerItem;
  checked: boolean;
  /** Item or whole picker disabled. */
  disabled: boolean;
  /** Check id of the row (prefix + item id). */
  checkId: string;
  /** Toggles the row like the default check box. */
  toggle: (checked: boolean) => void;
}

/** Texts of the picker; provide localized ones app-wide with {@link provideFpcCheckPickerLabels}. Inputs still win. */
export interface FpcCheckPickerLabels {
  searchPlaceholder: string;
  noMatches: string;
  selectAll: string;
  selectedCount: (selected: number, total: number) => string;
}

const DEFAULT_LABELS: FpcCheckPickerLabels = {
  searchPlaceholder: 'Search',
  noMatches: 'No entries match your search',
  selectAll: 'Select all shown entries',
  selectedCount: (selected, total) => `${selected} of ${total} selected`,
};

export const FPC_CHECK_PICKER_LABELS = new InjectionToken<FpcCheckPickerLabels>('FPC_CHECK_PICKER_LABELS', {
  providedIn: 'root',
  factory: () => DEFAULT_LABELS,
});

/** App-wide (localized) picker texts, e.g. in `app.config.ts` with `$localize`. */
export function provideFpcCheckPickerLabels(labels: Partial<FpcCheckPickerLabels>): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: FPC_CHECK_PICKER_LABELS, useValue: { ...DEFAULT_LABELS, ...labels } }]);
}

/**
 * Returns the previous value of a key while its JSON stays equal. For templates that build picker items or selected
 * ids in a method (eager change detection): the bound input keeps its reference, so no dev-mode
 * "expression changed" error and no needless re-render.
 */
export class FpcCheckPickerMemo {
  private readonly cache = new Map<string, { json: string; value: unknown }>();

  stable<T>(key: string, value: T): T {
    const json = JSON.stringify(value);
    const hit = this.cache.get(key);

    if (hit && hit.json === json) {
      return hit.value as T;
    }

    this.cache.set(key, { json, value });

    return value;
  }
}

/** Custom row content (rows with more than one control, prices, badges, ...). */
@Directive({ selector: 'ng-template[fpcCheckPickerRow]', standalone: true })
export class FpcCheckPickerRowDirective {
  readonly template = inject<TemplateRef<FpcCheckPickerRowContext>>(TemplateRef);

  static ngTemplateContextGuard(_dir: FpcCheckPickerRowDirective, _ctx: unknown): _ctx is FpcCheckPickerRowContext {
    return true;
  }
}

/** Case-insensitive match of every search word against label, hint, code, keywords and id (or `searchText`). */
export function filterFpcCheckPickerItems(
  items: readonly FpcCheckPickerItem[],
  query: string,
): readonly FpcCheckPickerItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return items;
  }

  return items.filter((item) => {
    const text = (
      item.searchText ?? [item.label, item.hint, item.code, item.keywords, item.id].filter(Boolean).join(' ')
    ).toLowerCase();

    return words.every((word) => text.includes(word));
  });
}

/**
 * Searchable multi-select check list (the personal access token "Scopes" pattern): a header with a select-all box for
 * the shown entries and the selected count, a flat search strip and a scrollable list. Controlled: bind `selected`
 * and handle `selectedChange` (the new id list); `toggled` / `selectAllChanged` report the single changes for
 * callers with their own selection rules (locked entries, dependent selections). Rows default to a check box with
 * label, hint and code line; project an `ng-template[fpcCheckPickerRow]` for richer rows.
 */
@Component({
  selector: 'fpc-check-picker',
  standalone: true,
  imports: [NgTemplateOutlet, FpcEmptyStateComponent, FpcFormCheckComponent, FpcSearchFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './check-picker.component.html',
  styleUrl: './check-picker.component.scss',
  host: { class: 'fpc-check-picker d-block' },
})
export class FpcCheckPickerComponent {
  private readonly labels = inject(FPC_CHECK_PICKER_LABELS);

  readonly items = input<readonly FpcCheckPickerItem[] | null | undefined>([]);
  readonly selected = input<readonly string[] | null | undefined>([]);
  /** Unique per form: prefix of the check ids and test ids. */
  readonly idPrefix = input.required<string>();
  readonly disabled = input(false);
  /** Select-all box for the shown entries (off for product choices such as paid add-ons). */
  readonly selectAll = input(true);
  readonly searchPlaceholder = input<string | null>(null);
  readonly noMatchesText = input<string | null>(null);
  /**
   * Shown when there are no items at all (not just no search matches): a small empty state inside the picker's own
   * frame, without select-all and search, so an empty list keeps the bordered box instead of a bare line.
   */
  readonly emptyText = input<string | null>(null);
  readonly emptyIcon = input('inbox');
  readonly selectAllAriaLabel = input<string | null>(null);
  /** Maximum height of the scrolling list. */
  readonly maxHeight = input('18rem');

  readonly selectedChange = output<string[]>();
  readonly toggled = output<{ id: string; checked: boolean }>();
  readonly selectAllChanged = output<{ ids: string[]; checked: boolean }>();

  protected readonly rowTemplate = contentChild(FpcCheckPickerRowDirective);
  protected readonly search = signal('');

  private readonly selectedSet = computed(() => new Set(this.selected() ?? []));
  protected readonly allItems = computed(() => this.items() ?? []);
  protected readonly visibleItems = computed(() => filterFpcCheckPickerItems(this.allItems(), this.search()));
  /** Shown entries select-all checks. */
  private readonly selectableVisible = computed(() =>
    this.visibleItems().filter((item) => !item.disabled && !item.excludeFromSelectAll),
  );

  protected readonly selectedCount = computed(
    () => this.allItems().filter((item) => this.selectedSet().has(item.id)).length,
  );
  protected readonly countText = computed(() =>
    this.labels.selectedCount(this.selectedCount(), this.allItems().length),
  );
  protected readonly allShownSelected = computed(() => {
    const selectable = this.selectableVisible();

    return selectable.length > 0 && selectable.every((item) => this.selectedSet().has(item.id));
  });
  protected readonly someShownSelected = computed(() => {
    const selectable = this.selectableVisible();
    const count = selectable.filter((item) => this.selectedSet().has(item.id)).length;

    return count > 0 && count < selectable.length;
  });

  protected readonly placeholder = computed(() => this.searchPlaceholder() ?? this.labels.searchPlaceholder);
  protected readonly noMatches = computed(() => this.noMatchesText() ?? this.labels.noMatches);
  protected readonly selectAllLabel = computed(() => this.selectAllAriaLabel() ?? this.labels.selectAll);

  isChecked(id: string): boolean {
    return this.selectedSet().has(id);
  }

  checkIdOf(item: FpcCheckPickerItem): string {
    return `${this.idPrefix()}-${item.id}`;
  }

  isRowDisabled(item: FpcCheckPickerItem): boolean {
    return this.disabled() || item.disabled === true;
  }

  toggle(id: string, checked: boolean): void {
    const item = this.allItems().find((entry) => entry.id === id);

    if (!item || this.isRowDisabled(item) || this.isChecked(id) === checked) {
      return;
    }

    const current = this.selected() ?? [];

    this.toggled.emit({ id, checked });
    this.selectedChange.emit(checked ? [...current, id] : current.filter((entry) => entry !== id));
  }

  /** Selects or clears the shown, enabled entries (the search narrows what select-all affects). */
  toggleAllShown(checked: boolean): void {
    if (this.disabled()) {
      return;
    }

    const ids = (checked ? this.selectableVisible() : this.visibleItems().filter((item) => !item.disabled))
      .map((item) => item.id)
      .filter((id) => this.isChecked(id) !== checked);

    if (ids.length === 0) {
      return;
    }

    const current = this.selected() ?? [];

    this.selectAllChanged.emit({ ids, checked });
    this.selectedChange.emit(checked ? [...current, ...ids] : current.filter((entry) => !ids.includes(entry)));
  }

  rowContext(item: FpcCheckPickerItem): FpcCheckPickerRowContext {
    return {
      $implicit: item,
      checked: this.isChecked(item.id),
      disabled: this.isRowDisabled(item),
      checkId: this.checkIdOf(item),
      toggle: (checked: boolean) => this.toggle(item.id, checked),
    };
  }
}
