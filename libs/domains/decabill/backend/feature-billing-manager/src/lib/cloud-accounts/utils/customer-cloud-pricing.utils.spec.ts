import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import { PricingService } from '../../services/pricing.service';

import {
  addonCatalogTarget,
  addonPricingViewFor,
  customerCloudPlanPricingView,
  ignoresInfrastructureBase,
  planCatalogTarget,
  planPricingViewFor,
  priceVariantOf,
} from './customer-cloud-pricing.utils';

function plan(overrides: Partial<ServicePlanEntity> = {}): ServicePlanEntity {
  return {
    id: 'plan-1',
    basePrice: '10',
    marginPercent: '20',
    marginFixed: '1',
    autoRecalculatePriceDaily: true,
    customerCloudPricingMode: 'standard',
    customerCloudBasePrice: '3',
    customerCloudMarginPercent: '0',
    customerCloudMarginFixed: '2',
    ...overrides,
  } as ServicePlanEntity;
}

describe('customer-cloud-pricing.utils', () => {
  const pricing = new PricingService();

  it('keeps standard prices when the plan uses standard customer cloud pricing', () => {
    const source = plan();

    expect(customerCloudPlanPricingView(source)).toBe(source);
    expect(pricing.calculate(planPricingViewFor(source, 'customer_cloud'), 50).totalPrice).toBe(61);
    expect(planCatalogTarget(planPricingViewFor(source, 'customer_cloud'))).toBe(CatalogPriceTargetType.SERVICE_PLAN);
  });

  it('applies the custom price set and ignores the infrastructure base', () => {
    const view = planPricingViewFor(plan({ customerCloudPricingMode: 'custom' }), 'customer_cloud');

    expect(view.pricingVariant).toBe('customer_cloud');
    expect(view.autoRecalculatePriceDaily).toBe(false);
    expect(ignoresInfrastructureBase(view)).toBe(true);
    // 3 base + 0 % + 2 fixed; the server type base of 50 is never charged.
    expect(pricing.calculate(view, 50).totalPrice).toBe(5);
    expect(planCatalogTarget(view)).toBe(CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD);
  });

  it('leaves standard subscriptions on the standard prices', () => {
    const source = plan({ customerCloudPricingMode: 'custom' });

    expect(planPricingViewFor(source, 'standard')).toBe(source);
    expect(planPricingViewFor(source, null)).toBe(source);
  });

  it('builds addon views of the custom price set only', () => {
    const addon = {
      id: 'addon-1',
      basePrice: '4',
      customerCloudPricingMode: 'custom',
      customerCloudBasePrice: '1.5',
    } as AddonEntity;

    expect(addonPricingViewFor(addon, 'customer_cloud').basePrice).toBe('1.5');
    expect(addonCatalogTarget(addonPricingViewFor(addon, 'customer_cloud'))).toBe(
      CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD,
    );
    expect(addonPricingViewFor(addon, 'standard')).toBe(addon);
    expect(addonPricingViewFor({ ...addon, customerCloudPricingMode: 'standard' }, 'customer_cloud').basePrice).toBe(
      '4',
    );
  });

  it('maps the order flag to the price variant', () => {
    expect(priceVariantOf(true)).toBe('customer_cloud');
    expect(priceVariantOf(false)).toBe('standard');
  });
});
