import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';

import { FpcModalComponent } from '../modal/modal.component';
import { FpcSpinnerComponent } from '../spinner/spinner.component';

/** One entry of the palette. */
export interface FpcCommandItem<T = unknown> {
  id: string;
  label: string;
  /** Muted text after the label (kind, project, path). */
  hint?: string | null;
  /** Bootstrap icon name without `bi-`. */
  icon?: string | null;
  /** Short badge at the end (shortcut, "Action", "Go to tab"). */
  badge?: string | null;
  data?: T;
}

export interface FpcCommandGroup<T = unknown> {
  id: string;
  label: string;
  items: readonly FpcCommandItem<T>[];
}

/** An activated entry; `newTab` when Ctrl / ⌘ was held. */
export interface FpcCommandActivateEvent<T = unknown> {
  item: FpcCommandItem<T>;
  group: FpcCommandGroup<T>;
  newTab: boolean;
}

/**
 * Command palette shell (Ctrl / ⌘ K style): a query field and grouped results with ↑ ↓ / Enter
 * keyboard navigation (`role="combobox"` + `listbox`). Data stays in the consumer: it listens to
 * `query` and passes `groups`.
 *
 * `--fpc-command-palette-min-height` on the host reserves the height of the results (results that arrive in parts).
 *
 * Slots: `[fpcCommandPaletteEmpty]` (no entries), `[fpcCommandPaletteFooter]` (key hints, "All results").
 */
@Component({
  selector: 'fpc-command-palette',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcModalComponent, FpcSpinnerComponent],
  host: { class: 'fpc-command-palette' },
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.scss',
})
export class FpcCommandPaletteComponent<T = unknown> {
  private static nextId = 0;

  readonly open = model(false);
  readonly query = model('');
  readonly groups = input<readonly FpcCommandGroup<T>[]>([]);
  readonly loading = input(false);
  readonly title = input('Search');
  readonly placeholder = input('Search or type a command');
  readonly inputLabel = input('Search');

  readonly itemActivate = output<FpcCommandActivateEvent<T>>();

  protected readonly listId = `fpc-command-palette-${FpcCommandPaletteComponent.nextId++}`;
  protected readonly visibleGroups = computed(() => this.groups().filter((group) => group.items.length > 0));
  readonly entries = computed(() =>
    this.visibleGroups().flatMap((group) => group.items.map((item) => ({ group, item }))),
  );
  readonly activeIndex = signal(0);
  protected readonly activeEntry = computed(() => this.entries()[this.activeIndex()] ?? null);
  protected readonly activeDomId = computed(() => {
    const entry = this.activeEntry();

    return entry ? this.domId(entry.group.id, entry.item.id) : null;
  });

  /** Entry the user moved to with the arrow keys or the pointer; typing forgets it. */
  private chosenDomId: string | null = null;

  constructor() {
    // New results: start at the top again, unless the entry the user moved to is still there (results may arrive late).
    effect(() => {
      const entries = this.entries();

      untracked(() => {
        const chosen = this.chosenDomId;
        const index = chosen ? entries.findIndex(({ group, item }) => this.domId(group.id, item.id) === chosen) : -1;

        this.activeIndex.set(Math.max(index, 0));
      });
    });
    effect(() => {
      if (this.open()) this.chosenDomId = null;
    });
  }

  show(): void {
    this.open.set(true);
  }

  close(): void {
    this.open.set(false);
  }

  protected domId(groupId: string, itemId: string): string {
    return `${this.listId}-${groupId}-${itemId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  protected isActive(groupId: string, itemId: string): boolean {
    const entry = this.activeEntry();

    return !!entry && entry.group.id === groupId && entry.item.id === itemId;
  }

  protected hover(groupId: string, itemId: string): void {
    const index = this.entries().findIndex((entry) => entry.group.id === groupId && entry.item.id === itemId);

    if (index >= 0 && index !== this.activeIndex()) {
      this.activeIndex.set(index);
      this.chosenDomId = this.activeDomId();
    }
  }

  protected onInput(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
    this.chosenDomId = null;
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.entries().length;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();

        if (count > 0) this.moveTo((this.activeIndex() + 1) % count);

        break;
      case 'ArrowUp':
        event.preventDefault();

        if (count > 0) this.moveTo((this.activeIndex() - 1 + count) % count);

        break;

      case 'Enter': {
        event.preventDefault();
        event.stopPropagation();
        const entry = this.activeEntry();

        if (entry) this.activate(entry.group, entry.item, event);

        break;
      }
    }
  }

  /** Arrow keys: the entry stays in view in a long list. */
  private moveTo(index: number): void {
    this.activeIndex.set(index);
    this.chosenDomId = this.activeDomId();

    const element = this.chosenDomId ? document.getElementById(this.chosenDomId) : null;

    element?.scrollIntoView?.({ block: 'nearest' });
  }

  protected activate(group: FpcCommandGroup<T>, item: FpcCommandItem<T>, event: MouseEvent | KeyboardEvent): void {
    this.itemActivate.emit({ item, group, newTab: event.ctrlKey || event.metaKey });
  }
}
