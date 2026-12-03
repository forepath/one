import { CommonModule } from '@angular/common';
import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';

import { priceUnavailableLabel } from '../customer-price.util';

import {
  formatPricingCurrencyAmount,
  type PricingTotalsLeadingRow,
  type PricingTotalsSummary,
} from './pricing-totals.util';

export type PricingTotalsSummaryVariant = 'tertiary' | 'primary';

@Component({
  selector: 'framework-pricing-totals-summary',
  standalone: true,
  imports: [CommonModule, FpcSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './pricing-totals-summary.component.html',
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

  readonly priceUnavailableLabel = priceUnavailableLabel();

  get isPrimary(): boolean {
    return this.variant === 'primary';
  }

  formatAmount(amount: number | null): string {
    return formatPricingCurrencyAmount(amount, this.currency);
  }
}
