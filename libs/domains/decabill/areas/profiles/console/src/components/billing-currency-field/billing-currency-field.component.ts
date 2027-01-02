import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { CustomerCurrencyBlocker } from '@decabill/profiles-api';
import { CurrencySelectComponent } from '@forepath/decabill/frontend/ui-currency';
import {
  FpcFormFieldComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
} from '@forepath/shared/frontend/ui-components';

import { customerCurrencyBlockerLabel } from '../../labels/billing-currency.labels';

/**
 * Billing currency of a customer (billing profile forms of the portal and the admin customer page). The currency can
 * only be changed while nothing is open: otherwise the select is disabled and the open items are listed. `currency`
 * is the effective currency (shown); the tenant default (EUR) when the profile has none.
 */
@Component({
  selector: 'decabill-billing-currency-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormFieldComponent, FpcKeyValueListComponent, CurrencySelectComponent],
  templateUrl: './billing-currency-field.component.html',
})
export class BillingCurrencyFieldComponent {
  /** Effective billing currency (ISO 4217, upper-case). */
  readonly currency = model<string>('EUR');
  readonly controlId = input('billingCurrency');
  /** Whether the currency may change now (nothing open). */
  readonly changeable = input(true);
  /** Open items that keep the currency fixed. */
  readonly blockers = input<readonly CustomerCurrencyBlocker[]>([]);
  readonly disabled = input(false);

  readonly changeableHint = $localize`:@@featureBillingCurrency-hint:Prices, invoices and payments use this currency. It can only be changed while nothing is open.`;

  /** Open item kinds with their count (key = reason). */
  readonly blockerItems = computed<FpcKeyValueItem[]>(() =>
    this.blockers().map((blocker) => ({
      key: blocker.reason,
      label: customerCurrencyBlockerLabel(blocker.reason),
      value: blocker.count,
    })),
  );
}
