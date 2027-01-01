import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcAlertComponent, FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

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
  templateUrl: './fx-notice.component.html',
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
