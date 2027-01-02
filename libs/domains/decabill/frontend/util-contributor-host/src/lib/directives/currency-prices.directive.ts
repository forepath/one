import {
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';

import { CURRENCY_PRICES } from '../constants/profile-fields.tokens';
import type { CurrencyPriceRow } from '../types/currency-price.types';

/**
 * The console's editor for prices in other currencies:
 * `<ng-container decabillCurrencyPrices targetType="employee_hourly_rate" idPrefix="rate" [(rows)]="rows" />`.
 */
@Directive({ selector: 'ng-container[decabillCurrencyPrices]' })
export class CurrencyPricesDirective implements OnInit {
  private readonly component = inject(CURRENCY_PRICES);
  private readonly container = inject(ViewContainerRef);

  /** What has the price, as the catalog names it. */
  readonly targetType = input.required<string>();
  /** Start of the ids of the fields. */
  readonly idPrefix = input.required<string>();
  /** Currency of the price itself. It cannot be chosen again. */
  readonly baseCurrency = input<string | null | undefined>(undefined);
  readonly rows = model<CurrencyPriceRow[]>([]);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('targetType', this.targetType),
        inputBinding('idPrefix', this.idPrefix),
        inputBinding('baseCurrency', this.baseCurrency),
        twoWayBinding('rows', this.rows),
      ],
    });
  }
}
