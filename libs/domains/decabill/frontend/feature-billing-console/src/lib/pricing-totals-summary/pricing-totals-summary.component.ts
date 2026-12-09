import { CommonModule } from '@angular/common';
import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';

import { priceUnavailableLabel } from '../customer-price.util';

import {
  formatPricingCurrencyAmount,
  type PricingTotalsLeadingRow,
  type PricingTotalsSummary,
  type PricingTotalsTrailingGroup,
} from './pricing-totals.util';

export type PricingTotalsSummaryVariant = 'tertiary' | 'primary';

/** `box`: one coloured box (plan wizard); `cards`: mini cards without a surrounding box (cart, checkout). */
export type PricingTotalsSummaryLayout = 'box' | 'cards';

@Component({
  selector: 'framework-pricing-totals-summary',
  standalone: true,
  imports: [CommonModule, FpcSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './pricing-totals-summary.component.html',
  styles: [
    // Card header strip: tinted like the cart line headers; header and body with the paddings of the line boxes
    // (0.75 rem / 1 rem), overridable per page (`--pricing-totals-card-*-padding`).
    '.pricing-totals__group-header { background-color: var(--bs-tertiary-bg); padding: var(--pricing-totals-card-header-padding, 0.75rem 1rem); }',
    '.pricing-totals__card-body { padding: var(--pricing-totals-card-body-padding, 0.75rem 1rem); }',
  ],
})
export class PricingTotalsSummaryComponent {
  @Input() summary: PricingTotalsSummary | null = null;
  @Input() loading = false;
  @Input() leadingRows: PricingTotalsLeadingRow[] = [];
  @Input() variant: PricingTotalsSummaryVariant = 'tertiary';
  /** ISO 4217 code of all amounts (EUR when not set). */
  @Input() currency: string | null | undefined = null;
  /** Warning below the totals (e.g. an item has no price in the customer's currency). */
  @Input() unavailableHint: string | null = null;
  @Input() layout: PricingTotalsSummaryLayout = 'box';
  /** Label of the total row instead of "Total"; in the card layout the title of the first card (e.g. "Due now"). */
  @Input() totalLabel: string | null = null;
  /**
   * Card layout: cards after the "now" card, each with its own net subtotal, taxes and gross total (e.g. the cart's
   * recurring plan prices per billing interval, titled by the interval).
   */
  @Input() trailingGroups: PricingTotalsTrailingGroup[] = [];
  /** Card layout: classes of the card titles ("Now", "Monthly", ...); e.g. `h6 mb-0` to match a page's card headers. */
  @Input() cardTitleClass = 'fw-semibold';

  readonly priceUnavailableLabel = priceUnavailableLabel();

  get isPrimary(): boolean {
    return this.variant === 'primary';
  }

  formatAmount(amount: number | null): string {
    return formatPricingCurrencyAmount(amount, this.currency);
  }
}
