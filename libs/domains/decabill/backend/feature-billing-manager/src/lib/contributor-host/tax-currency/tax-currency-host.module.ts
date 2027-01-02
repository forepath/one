import { CURRENCIES_IN_USE, PAYMENT_LIMITS } from '@decabill/tax-currency-api';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type } from '@nestjs/common';

import { CurrenciesInUseService } from './currencies-in-use.service';
import { PaymentLimitsService } from './payment-limits.service';

const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const OFFERS = [offer(CURRENCIES_IN_USE, CurrenciesInUseService), offer(PAYMENT_LIMITS, PaymentLimitsService)];

/** What the prices of the area tax-currency need from areas that are still in this library, or above it. */
@Global()
@Module({
  providers: [CurrenciesInUseService, PaymentLimitsService, ...OFFERS],
  exports: OFFERS.map(({ provide }) => provide),
})
export class TaxCurrencyHostModule {}
