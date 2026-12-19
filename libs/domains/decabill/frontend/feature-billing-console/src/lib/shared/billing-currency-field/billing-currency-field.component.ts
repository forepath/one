import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type {
  CustomerCurrencyBlocker,
  CustomerCurrencyBlockerReason,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormFieldComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
} from '@forepath/shared/frontend/ui-components';

import { CurrencySelectComponent } from '../currency-select/currency-select.component';

/** Warning shown on the billing currency card while the currency cannot be changed (something is still open). */
export function billingCurrencyLockedLabel(): string {
  return $localize`:@@featureBillingCurrency-lockedWarning:The billing currency cannot be changed while something is still open`;
}

/** Label of an open item kind that keeps the billing currency fixed. */
export function customerCurrencyBlockerLabel(reason: CustomerCurrencyBlockerReason): string {
  switch (reason) {
    case 'subscriptions':
      return $localize`:@@featureBillingCurrency-blocker-subscriptions:Subscriptions that have not ended`;
    case 'open_positions':
      return $localize`:@@featureBillingCurrency-blocker-openPositions:Charges not billed yet`;
    case 'invoices':
      return $localize`:@@featureBillingCurrency-blocker-invoices:Invoices with an open balance or credit`;
    case 'offers':
      return $localize`:@@featureBillingCurrency-blocker-offers:Offers awaiting an answer or not fulfilled yet`;
    case 'promotions':
      return $localize`:@@featureBillingCurrency-blocker-promotions:Promotion credit left`;
    default:
      return reason;
  }
}

/**
 * Billing currency of a customer (billing profile forms of the portal and the admin customer page). The currency can
 * only be changed while nothing is open: otherwise the select is disabled and the open items are listed. `currency`
 * is the effective currency (shown); the tenant default (EUR) when the profile has none.
 */
@Component({
  selector: 'framework-billing-currency-field',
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
