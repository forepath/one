import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FpcButtonGroupComponent } from '../button-group/button-group.component';

export type FpcSummaryCardTone = 'default' | 'primary' | 'success' | 'danger' | 'warning' | 'info';

/**
 * Single metric inside an `fpc-summary-bar`. Use the `value` input for plain text, or project
 * richer markup through `[fpcSummaryCardValue]` (import `FpcSummaryCardValueDirective`);
 * `[fpcSummaryCardActions]` sits to the right of the value on the same row, wrapped in an
 * `fpc-button-group` so icon/action buttons share alignment and gap. `icon` (Bootstrap icon name without `bi-`)
 * paints a large, faint glyph behind the card (decorative, `aria-hidden`): it marks the bar as a set of metric tiles
 * so it reads apart from an adjacent tab strip (user, 2026-10-29).
 */
@Component({
  selector: 'fpc-summary-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcButtonGroupComponent],
  host: {
    '[class]': '"fpc-summary-card fpc-summary-card--" + tone()',
    '[class.fpc-summary-card--with-icon]': '!!icon()',
  },
  templateUrl: './summary-card.component.html',
  styleUrl: './summary-card.component.scss',
})
export class FpcSummaryCardComponent {
  readonly label = input('');
  readonly value = input<string | null>(null);
  readonly tone = input<FpcSummaryCardTone>('default');
  /** Faint background glyph (Bootstrap icon name without `bi-`), decorative. */
  readonly icon = input<string | null>(null);
}
