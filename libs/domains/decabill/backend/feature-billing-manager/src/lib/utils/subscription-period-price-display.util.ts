import { type ComputeLinesOptions, type TaxCalculationApi } from '@decabill/tax-currency-api';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';

import { planPricingViewFor } from '../catalog/utils/customer-cloud-pricing.utils';
import {
  resolveSubscriptionBillingBaseOverride,
  type SubscriptionItemBillingContext,
} from '../catalog/utils/period-price.utils';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { ignoreProviderPriceUnavailable } from '../servers/utils/provider-price.utils';
import type { ProviderServerTypesService } from '../services/provider-server-types.service';
import type { SubscriptionCurrencyPricingService } from '../services/subscription-currency-pricing.service';

import { resolvePlanTaxCategory } from './plan-tax.utils';
import { extractSubscriptionCurrencyPricing } from './subscription-currency-pricing.util';

/**
 * Display only: gross plan price per billing period of a subscription in a currency other than EUR (its own
 * `currency`), from the frozen currency pricing snapshot of its items, like the period invoice. `undefined` when the
 * price needs an exchange rate and none exists (no price shown instead of failing the response).
 */
export async function resolvePeriodTotalPriceInCurrency(params: {
  currency: string;
  plan: ServicePlanEntity;
  /** Price set of the subscription (customer cloud prices for `customer_cloud`). */
  priceVariant?: string | null;
  items: SubscriptionItemBillingContext[];
  subscriptionCurrencyPricing: SubscriptionCurrencyPricingService | undefined;
  providerServerTypesService: ProviderServerTypesService;
  taxCalculationService: TaxCalculationApi;
  computeOptions?: ComputeLinesOptions;
}): Promise<number | undefined> {
  if (!params.subscriptionCurrencyPricing) {
    return undefined;
  }

  try {
    const eurBase = await resolveSubscriptionBillingBaseOverride(
      params.items,
      params.plan,
      params.providerServerTypesService,
    );
    const net = await params.subscriptionCurrencyPricing.planPeriodNet({
      currency: params.currency,
      plan: planPricingViewFor(params.plan, params.priceVariant),
      eurBase,
      snapshot: extractSubscriptionCurrencyPricing(params.items),
    });

    return params.taxCalculationService.computeLines(
      [
        {
          description: 'Subscription period',
          quantity: 1,
          unitPriceNet: net,
          taxCategory: resolvePlanTaxCategory(params.plan),
        },
      ],
      params.computeOptions,
    ).totalGross;
  } catch (error) {
    if (error instanceof CurrencyPriceUnavailableException) {
      return undefined;
    }

    return ignoreProviderPriceUnavailable(error);
  }
}
