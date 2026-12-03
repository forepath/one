import { Pipe, PipeTransform, inject } from '@angular/core';

import { LandingCurrencyService } from './landing-currency.service';
import type { LandingPriceOptions } from './landing-price';

/**
 * A fixed EUR price of the page copy in the visitor's currency: `{{ 30.54 | landingPrice }}`, `{{ 499 | landingPrice: 0 }}`
 * (the argument: fraction digits as written in the EUR copy, or {@link LandingPriceOptions}).
 * Converted with the current exchange rate and formatted in the page locale; without a rate for the active currency
 * (and during server rendering) the EUR amount is shown unchanged. Impure: follows the currency and rate signals.
 */
@Pipe({ name: 'landingPrice', standalone: true, pure: false })
export class LandingPricePipe implements PipeTransform {
  private readonly currencyService = inject(LandingCurrencyService);

  transform(eurAmount: number | null | undefined, options?: LandingPriceOptions | number): string {
    if (eurAmount === null || eurAmount === undefined || !Number.isFinite(eurAmount)) {
      return '';
    }

    return this.currencyService.format(eurAmount, typeof options === 'number' ? { decimals: options } : options);
  }
}
