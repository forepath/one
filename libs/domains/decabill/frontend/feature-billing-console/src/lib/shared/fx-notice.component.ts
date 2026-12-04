import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FpcAlertComponent, FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

import { formatBillingMoney } from '../billing-format';

/** Amount a report left out because no exchange rate into its currency exists (amount in the original currency). */
export interface FxUnconvertedAmount {
  currency: string;
  amount: number;
}

/**
 * Warning for figures converted into one currency: lists the amounts left out for lack of an exchange rate (one badge
 * per currency) and, optionally, how many foreign-currency documents still wait for a rate. Renders nothing when the
 * figures are complete.
 */
@Component({
  selector: 'framework-fx-notice',
  standalone: true,
  imports: [FpcAlertComponent, FpcBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <fpc-alert variant="warning" icon="currency-exchange" [flush]="flush()" data-testid="fx-notice">
        @if (amounts().length > 0) {
          <p class="mb-1" i18n="@@featureFxNotice-unconverted">
            Not included in the figures because no exchange rate exists yet:
          </p>
          <div class="d-flex flex-wrap gap-1 mb-1">
            @for (item of amounts(); track item.currency) {
              <fpc-badge tone="warning" data-testid="fx-notice-amount">{{ money(item) }}</fpc-badge>
            }
          </div>
        }
        @if (pendingDocuments() > 0) {
          <p class="mb-1" i18n="@@featureFxNotice-pending">
            {{ pendingDocuments() }} foreign-currency documents wait for an exchange rate of their date and are booked
            as soon as one exists:
          </p>
          <div class="d-flex flex-wrap gap-1 mb-1">
            @for (currency of pendingCurrencies(); track currency) {
              <fpc-badge tone="warning" data-testid="fx-notice-pending-currency">{{ currency }}</fpc-badge>
            }
          </div>
        }
        <p class="mb-0 small" i18n="@@featureFxNotice-hint">
          Exchange rates come from the ECB daily; missing dates can be entered under Exchange rates.
        </p>
      </fpc-alert>
    }
  `,
})
export class FxNoticeComponent {
  /** Amounts left out per currency. */
  readonly unconverted = input<readonly FxUnconvertedAmount[] | null | undefined>([]);
  readonly pendingDocuments = input(0);
  readonly pendingCurrencies = input<readonly string[]>([]);
  readonly flush = input(true);

  readonly amounts = computed(() => (this.unconverted() ?? []).filter((item) => item.amount !== 0));
  readonly visible = computed(() => this.amounts().length > 0 || this.pendingDocuments() > 0);

  money(item: FxUnconvertedAmount): string {
    return formatBillingMoney(item.amount, item.currency);
  }
}
