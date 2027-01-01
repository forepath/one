import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, model } from '@angular/core';
import type { CatalogPriceTargetType } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { CatalogCurrencyPricesComponent } from '../catalog-currency-prices/catalog-currency-prices.component';

import type { StartRateForm } from './start-rates.util';

/**
 * Setup fee and first price of a plan or add-on, next to its regular price. Both are optional: without a first price
 * the regular price applies from the start.
 */
@Component({
  selector: 'framework-start-rates-fields',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CatalogCurrencyPricesComponent, FpcFormControlComponent, FpcFormFieldComponent, FpcInputGroupComponent],
  templateUrl: './start-rates-fields.component.html',
})
export class StartRatesFieldsComponent {
  readonly rates = model.required<StartRateForm>();
  readonly owner = input.required<'service_plan' | 'addon'>();
  /** Prices for services in the customer's own provider account. */
  readonly customerCloud = input(false, { transform: booleanAttribute });
  readonly baseCurrency = input.required<string>();
  readonly idPrefix = input.required<string>();
  readonly disabled = input(false);
  /** Customer price of a base price (plans add their margins); null: the entered amount is the customer price. */
  readonly estimate = input<((basePrice: string) => number | null) | null>(null);

  readonly setupTarget = computed(() => this.target('setup'));
  readonly firstTarget = computed(() => this.target('first'));
  readonly firstAmount = computed<number | string | null>(() => {
    const entered = this.rates().firstBasePrice;
    const estimate = this.estimate();

    return entered.trim() && estimate ? estimate(entered) : entered;
  });
  readonly firstEstimate = computed(() => {
    const amount = this.estimate() ? this.firstAmount() : null;

    return typeof amount === 'number' ? formatBillingMoney(amount, this.baseCurrency()) : null;
  });

  set(change: Partial<StartRateForm>): void {
    this.rates.update((rates) => ({ ...rates, ...change }));
  }

  private target(rate: 'setup' | 'first'): CatalogPriceTargetType {
    return `${this.owner()}_${rate}${this.customerCloud() ? '_customer_cloud' : ''}` as CatalogPriceTargetType;
  }
}
