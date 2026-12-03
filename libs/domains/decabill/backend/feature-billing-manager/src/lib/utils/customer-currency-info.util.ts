import { normalizeCurrency } from '@forepath/shared/shared/util-currency';

import type { CustomerCurrencyInfoDto } from '../dto/customer-billing-currency.dto';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { CustomerCurrencyService } from '../services/customer-currency.service';

/**
 * Billing currency fields of a customer profile response: stored value, effective currency and whether it may change
 * now (with the open business that blocks it).
 */
export async function buildCustomerCurrencyInfo(
  customerCurrency: CustomerCurrencyService,
  profile: Pick<CustomerProfileEntity, 'userId' | 'billingCurrency'>,
): Promise<CustomerCurrencyInfoDto> {
  const billingCurrency = profile.billingCurrency ? normalizeCurrency(profile.billingCurrency) : null;
  const currencyBlockers = await customerCurrency.openItems(profile.userId);

  return {
    billingCurrency,
    effectiveCurrency: billingCurrency ?? customerCurrency.tenantDefaultCurrency(),
    currencyChangeable: currencyBlockers.length === 0,
    currencyBlockers,
  };
}
