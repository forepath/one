import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type {
  CustomerCurrencyBlocker,
  CustomerCurrencyBlockerReason,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { CurrencySelectComponent } from './currency-select.component';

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
  imports: [FpcFormFieldComponent, CurrencySelectComponent],
  template: `
    <fpc-form-field
      [forId]="controlId()"
      i18n-label="@@featureBillingCurrency-label"
      label="Billing currency"
      [hint]="changeable() ? changeableHint : null"
    >
      <framework-currency-select
        [inputId]="controlId()"
        [(currency)]="currency"
        [disabled]="disabled() || !changeable()"
        i18n-ariaLabel="@@featureBillingCurrency-label"
        ariaLabel="Billing currency"
      />
    </fpc-form-field>
    @if (!changeable()) {
      <div class="form-text fpc-form-text--wrap" data-testid="billing-currency-blocked">
        <span i18n="@@featureBillingCurrency-blockedHint"
          >The billing currency can only be changed while nothing is open. Still open:</span
        >
        <ul class="mb-0 ps-3">
          @for (blocker of blockerItems(); track blocker.reason) {
            <li [attr.data-reason]="blocker.reason">
              {{ blocker.label }}: <span class="fw-semibold">{{ blocker.count }}</span>
            </li>
          }
        </ul>
      </div>
    }
  `,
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

  readonly blockerItems = computed(() =>
    this.blockers().map((blocker) => ({ ...blocker, label: customerCurrencyBlockerLabel(blocker.reason) })),
  );
}
