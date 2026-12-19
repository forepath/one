import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  ElementRef,
  EnvironmentProviders,
  inject,
  InjectionToken,
  Injector,
  afterNextRender,
  input,
  makeEnvironmentProviders,
  model,
  output,
  signal,
  TemplateRef,
} from '@angular/core';

import { FPC_CONTROL_SIZE } from '../control-size/control-size';
import { FpcEmptyStateComponent } from '../empty-state/empty-state.component';
import { FpcFormTextDirective } from '../truncate-title/form-text.directive';
import { FpcTruncateTitleDirective } from '../truncate-title/truncate-title.directive';

/** Texts of `fpc-list-editor` (English defaults; consumers pass localized ones). `{label}` = the item's label. */
export interface FpcListEditorLabels {
  add: string;
  remove: string;
  moveUp: string;
  moveDown: string;
  empty: string;
  /** Live-region announcements. */
  added: string;
  removed: string;
  moved: string;
}

export const FPC_LIST_EDITOR_DEFAULT_LABELS: FpcListEditorLabels = {
  add: 'Add',
  remove: 'Remove {label}',
  moveUp: 'Move {label} up',
  moveDown: 'Move {label} down',
  empty: 'No entries yet.',
  added: '{label} added',
  removed: '{label} removed',
  moved: '{label} moved',
};

/** App-wide (localized) texts of every `fpc-list-editor`; the `labels` input of one editor wins over them. */
export const FPC_LIST_EDITOR_LABELS = new InjectionToken<FpcListEditorLabels>('FPC_LIST_EDITOR_LABELS', {
  providedIn: 'root',
  factory: () => FPC_LIST_EDITOR_DEFAULT_LABELS,
});

/** Localized list editor texts for the whole app, e.g. in `app.config.ts` with `$localize`. */
export function provideFpcListEditorLabels(labels: Partial<FpcListEditorLabels>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: FPC_LIST_EDITOR_LABELS, useValue: { ...FPC_LIST_EDITOR_DEFAULT_LABELS, ...labels } },
  ]);
}

/** Context of the row template: the item, its index and position flags. */
export interface FpcListEditorItemContext<T> {
  $implicit: T;
  index: number;
  first: boolean;
  last: boolean;
  label: string;
}

/**
 * The row template of `fpc-list-editor` (`<ng-template fpcListEditorItem let-item let-i="index">`). Bind the editor's
 * items to `fpcListEditorItemOf` as well (`<ng-template fpcListEditorItem [fpcListEditorItemOf]="rates" let-rate>`) to
 * type `let-rate` under strict templates (like `ngForOf`); it is only used for type inference.
 */
@Directive({ selector: 'ng-template[fpcListEditorItem]', standalone: true })
export class FpcListEditorItemDirective<T = unknown> {
  readonly template = inject<TemplateRef<FpcListEditorItemContext<T>>>(TemplateRef);
  /** The rows (type inference of the template context only). */
  readonly fpcListEditorItemOf = input<readonly T[] | null | undefined>(undefined);

  static ngTemplateContextGuard<T>(
    _dir: FpcListEditorItemDirective<T>,
    _ctx: unknown,
  ): _ctx is FpcListEditorItemContext<T> {
    return true;
  }
}

/**
 * Marks custom add content of the `rows` layout (e.g. a picker and an Attach button): it closes the box as its last
 * row, in place of the built-in "+ Add" button.
 */
@Directive({ selector: '[fpcListEditorAdd]', standalone: true })
export class FpcListEditorAddDirective {}

/**
 * Extra row actions before Remove (`<ng-template fpcListEditorItemActions let-item>`), e.g. a download button
 * (a `btn btn-sm btn-dark` icon button; the editor sizes it to the same muted square as Remove). They stay when the editor is disabled.
 */
@Directive({ selector: 'ng-template[fpcListEditorItemActions]', standalone: true })
export class FpcListEditorItemActionsDirective<T = unknown> {
  readonly template = inject<TemplateRef<FpcListEditorItemContext<T>>>(TemplateRef);
  /** The rows (type inference of the template context only). */
  readonly fpcListEditorItemActionsOf = input<readonly T[] | null | undefined>(undefined);

  static ngTemplateContextGuard<T>(
    _dir: FpcListEditorItemActionsDirective<T>,
    _ctx: unknown,
  ): _ctx is FpcListEditorItemContext<T> {
    return true;
  }
}

/** A copy of `items` with the entry at `from` moved to `to` (out-of-range moves return the list unchanged). */
export function fpcListMove<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];

  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;

  const [item] = next.splice(from, 1);

  next.splice(to, 0, item);

  return next;
}

/** A copy of `items` without the entry at `index`. */
export function fpcListRemove<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

function fill(text: string, label: string): string {
  return text.replace('{label}', label);
}

let nextListEditorId = 0;
/** The first focusable control of a row (not its row actions). */
const FIRST_CONTROL = 'input, select, textarea, button:not(.fpc-list-editor__action)';

/**
 * Generic list / array editor (2026-10-29): rows of any content (the `fpcListEditorItem` template) with add, remove
 * and move up / down; `min` / `max` bound the count (Remove / Add disable). Three layouts:
 * - `layout="rows"` (2026-12-18, the standard for configurable entries such as rates, variables, custom data or
 *   lines): one bordered box with a header like a card's (the `label`, no count or hint around the box, and the muted
 *   icon-only add button in the column of the rows' remove buttons), rows separated by lines with each row's fields
 *   followed by the outline-danger trash. A projected `[fpcListEditorAdd]` row (e.g. a picker) replaces the header
 *   button as the box's footer. No move buttons unless `reorderable`.
 * - `layout="card"` (default): a bordered row with a title line, for objects with several fields.
 * - `layout="inline"`: one line per scalar.
 * Every layout removes with the same muted danger trash button (header-action tier, like the add button).
 *
 * Managed when `newItem` is set: Add appends `newItem()` (a factory, so every row gets its own object), Remove and
 * the moves update `[(items)]`. Without `newItem` it is controlled: Add, Remove and the moves only emit `add`,
 * `remove` and `move`, and the consumer replaces `items` (with a NEW array: the rows are tracked by reference).
 * Accessible: a labelled group with a list, buttons named after the row (`itemLabel`), focus kept on the moved row's
 * button / the next row after a removal, and a polite live region.
 */
@Component({
  selector: 'fpc-list-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FpcTruncateTitleDirective, FpcFormTextDirective, FpcEmptyStateComponent],
  host: {
    class: 'fpc-list-editor',
    role: 'group',
    '[attr.aria-labelledby]': 'label() ? headingId : null',
    '[attr.aria-label]': 'label() ? null : ariaLabel()',
    '[class.fpc-list-editor--inline]': "layout() === 'inline'",
    '[class.fpc-list-editor--rows]': "layout() === 'rows'",
    '[class.fpc-list-editor--sm]': 'compactLabel',
  },
  templateUrl: './list-editor.component.html',
  styleUrl: './list-editor.component.scss',
})
export class FpcListEditorComponent<T = unknown> {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly compactLabel = inject(FPC_CONTROL_SIZE) === 'sm';

  readonly items = model<readonly T[]>([]);
  /** Factory of a new row (Add); without it Add only emits `add`. */
  readonly newItem = input<(() => T) | null>(null);
  readonly label = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly required = input(false, { transform: booleanAttribute });
  /** The row's accessible name / card title, e.g. "Disk 2 · root". */
  readonly itemLabel = input<(item: T, index: number) => string>((_item, index) => `#${index + 1}`);
  readonly addLabel = input<string | null>(null);
  /** Empty-list text; `undefined` falls back to the (app-wide) `empty` label, `null` shows none. */
  readonly emptyText = input<string | null | undefined>(undefined);
  readonly min = input(0);
  readonly max = input<number | null>(null);
  /** Move up / down buttons; default on, except in the `rows` layout (opt in there). */
  readonly reorderable = input<boolean | null, unknown>(null, {
    transform: (value: unknown) => (value === null || value === undefined ? null : booleanAttribute(value)),
  });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly layout = input<'card' | 'inline' | 'rows'>('card');
  /** Per-row Remove: rows for which it returns false show no remove button (e.g. required or inherited entries). */
  readonly removable = input<((item: T, index: number) => boolean) | null>(null);
  /** Icon of the empty state in the `rows` layout (Bootstrap icon name). */
  readonly emptyIcon = input('inbox');
  readonly labels = input<Partial<FpcListEditorLabels>>({});

  readonly add = output<void>();
  readonly remove = output<number>();
  readonly move = output<{ from: number; to: number }>();

  protected readonly itemTemplate = contentChild(FpcListEditorItemDirective);
  protected readonly itemActions = contentChild(FpcListEditorItemActionsDirective);
  /** A projected `[fpcListEditorAdd]` row (rows layout) replaces the built-in add button. */
  protected readonly customAdd = contentChild(FpcListEditorAddDirective);
  protected readonly headingId = `fpc-list-editor-${nextListEditorId++}`;
  private readonly appLabels = inject(FPC_LIST_EDITOR_LABELS);
  protected readonly text = computed(() => ({ ...this.appLabels, ...this.labels() }));
  protected readonly canAdd = computed(() => {
    const max = this.max();

    return max === null || this.items().length < max;
  });
  protected readonly canRemove = computed(() => this.items().length > this.min());
  protected readonly emptyTextShown = computed(() => {
    const text = this.emptyText();

    return text === undefined ? this.text().empty : text;
  });
  /** Rows layout: the add button sits in the box header (unless a custom `[fpcListEditorAdd]` row replaces it). */
  protected readonly showHeaderAdd = computed(() => !this.disabled() && !this.customAdd());
  protected readonly showReorder = computed(() => this.reorderable() ?? this.layout() !== 'rows');
  protected readonly announcement = signal('');
  protected readonly fill = fill;

  protected isRemovable(item: T, index: number): boolean {
    return this.removable()?.(item, index) ?? true;
  }

  protected labelOf(item: T, index: number): string {
    return this.itemLabel()(item, index);
  }

  addItem(): void {
    if (!this.canAdd() || this.disabled()) return;

    const factory = this.newItem();

    if (factory) {
      const next = [...this.items(), factory()];

      this.items.set(next);
      this.announcement.set(fill(this.text().added, this.labelOf(next[next.length - 1], next.length - 1)));
      // Focus the new row's first control.
      this.focusAfterRender(next.length - 1, FIRST_CONTROL);
    }

    this.add.emit();

    if (!factory) {
      // Controlled: the consumer appended the row while handling `add`; focus its first control once it rendered.
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLElement>('.fpc-list-editor__item:last-child')
            ?.querySelector<HTMLElement>(FIRST_CONTROL)
            ?.focus(),
        { injector: this.injector },
      );
    }
  }

  removeItem(index: number): void {
    if (!this.canRemove() || this.disabled()) return;

    const label = this.labelOf(this.items()[index], index);
    const remaining = this.items().length - 1;

    if (this.newItem()) {
      this.items.set(fpcListRemove(this.items(), index));
    }

    this.announcement.set(fill(this.text().removed, label));
    this.remove.emit(index);

    if (remaining > 0) this.focusAfterRender(Math.min(index, remaining - 1), '.fpc-list-editor__action--remove');
    else
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[data-testid="fpc-list-editor-add"]')?.focus(),
        {
          injector: this.injector,
        },
      );
  }

  moveItem(from: number, to: number, direction: 'up' | 'down'): void {
    if (to < 0 || to >= this.items().length || this.disabled()) return;

    const label = this.labelOf(this.items()[from], from);

    if (this.newItem()) {
      this.items.set(fpcListMove(this.items(), from, to));
    }

    this.announcement.set(fill(this.text().moved, label));
    this.move.emit({ from, to });

    const other = direction === 'up' ? 'down' : 'up';

    this.focusAfterRender(
      to,
      `[data-testid="fpc-list-editor-${direction}"]:not(:disabled)`,
      `[data-testid="fpc-list-editor-${other}"]`,
    );
  }

  /** Focuses the first match of `selectors` (in order) inside row `index` once it rendered. */
  private focusAfterRender(index: number, ...selectors: string[]): void {
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelector<HTMLElement>(`.fpc-list-editor__item[data-index="${index}"]`);

        for (const selector of selectors) {
          const target = row?.querySelector<HTMLElement>(selector);

          if (target) {
            target.focus();

            return;
          }
        }
      },
      { injector: this.injector },
    );
  }
}
