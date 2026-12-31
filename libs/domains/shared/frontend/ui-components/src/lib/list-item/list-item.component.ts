import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';

export type FpcListItemVariant = 'default' | 'condensed';
export type FpcListItemRole = 'listitem' | 'option';

/**
 * List row with title, meta, and actions content slots.
 *
 * Meta uses the Bootstrap small type scale. Prefer Decabill admin-list markup for meta rows
 * (icon + text spans; optional colored first value).
 *
 * Action buttons: danger for delete (trash icon), warning for edit (pencil icon),
 * secondary for every other action.
 *
 * `count` shows a counter as small muted digits at the end of the row (never a badge). Badges stay for
 * states; `fpc-list-header` has no count.
 *
 * `variant="condensed"` tightens vertical padding for dense panels (e.g. search rows).
 */
@Component({
  selector: 'fpc-list-item',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'list-group-item fpc-list-item',
    '[class.list-group-item-action]': 'clickable()',
    '[class.active]': 'active()',
    '[class.disabled]': 'disabled()',
    '[class.fpc-list-item--condensed]': 'variant() === "condensed"',
    '[class.fpc-list-item--nowrap]': 'nowrap()',
    '[attr.role]': 'role()',
    '[attr.tabindex]': 'clickable() && !disabled() ? 0 : null',
    '[attr.aria-current]': 'role() === "listitem" && active() ? "true" : null',
    '[attr.aria-selected]': 'role() === "option" ? (active() ? "true" : "false") : null',
    '[attr.aria-disabled]': 'disabled() ? "true" : null',
  },
  templateUrl: './list-item.component.html',
  styleUrl: './list-item.component.scss',
})
export class FpcListItemComponent {
  readonly active = input(false);
  readonly disabled = input(false);
  readonly clickable = input(false);
  /** Unsaved / drifted highlight on the title/actions row (not nested content). */
  readonly dirty = input(false, { transform: booleanAttribute });
  readonly variant = input<FpcListItemVariant>('default');
  /**
   * Keeps title and actions on one line at any width; title and meta are cut off with an ellipsis. For rows whose
   * actions are small (icons, a counter), not for button clusters.
   */
  readonly nowrap = input(false, { transform: booleanAttribute });
  /** `option` inside `fpc-list role="listbox"`: `active` becomes `aria-selected` instead of `aria-current`. */
  readonly role = input<FpcListItemRole>('listitem');

  /** Counter at the end of the row (e.g. `3` or `2 / 5`); `null` hides it, `0` is shown. */
  readonly count = input<number | string | null>(null);
  /** `warning` marks counters that need attention (e.g. pending security updates). */
  readonly countTone = input<'warning' | null>(null);
  /** Tooltip that says what is counted. */
  readonly countLabel = input<string | null>(null);

  protected readonly hasCount = computed(() => {
    const count = this.count();

    return count !== null && count !== undefined && count !== '';
  });

  readonly selected = output<void>();

  @HostListener('click')
  protected onClick(): void {
    this.emitSelection();
  }

  @HostListener('keydown.enter', ['$event'])
  @HostListener('keydown.space', ['$event'])
  protected onKeydown(event: Event): void {
    if (!this.clickable() || this.disabled()) {
      return;
    }

    event.preventDefault();
    this.emitSelection();
  }

  private emitSelection(): void {
    if (!this.clickable() || this.disabled()) {
      return;
    }

    this.selected.emit();
  }
}
