import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One active filter, e.g. parsed from `kind:VirtualMachine` or `-status:ready` in a search field. */
export interface FpcFilterChip {
  /** Stable key, used for tracking and returned on removal. */
  id: string;
  /** Field name (`kind`); omitted for free-text terms. */
  field?: string;
  value: string;
  /** `-field:value`: excludes matches. */
  negated?: boolean;
  /** Display text; defaults to `field:value` (with a leading `−` when negated). */
  label?: string;
}

export function fpcFilterChipText(chip: FpcFilterChip): string {
  if (chip.label) return chip.label;

  const body = chip.field ? `${chip.field}:${chip.value}` : chip.value;

  return chip.negated ? `−${body}` : body;
}

/**
 * Active `field:value` filters as removable chips (below or inside a toolbar). Presentational:
 * the consumer parses the query and rewrites it when a chip is removed.
 */
@Component({
  selector: 'fpc-filter-chips',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-filter-chips' },
  templateUrl: './filter-chips.component.html',
  styleUrl: './filter-chips.component.scss',
})
export class FpcFilterChipsComponent {
  readonly chips = input<readonly FpcFilterChip[]>([]);
  readonly ariaLabel = input('Active filters');
  readonly removeLabel = input('Remove filter');
  /** Text of the "clear all" link shown with two or more chips; empty hides it. */
  readonly clearLabel = input('Clear all');

  readonly removeChip = output<FpcFilterChip>();
  readonly clearAll = output<void>();

  protected text(chip: FpcFilterChip): string {
    return fpcFilterChipText(chip);
  }
}
