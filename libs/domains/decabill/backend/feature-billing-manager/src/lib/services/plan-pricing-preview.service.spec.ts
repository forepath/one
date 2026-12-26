import { BillingIntervalType } from '../entities/service-plan.entity';

import { PlanPricingPreviewService, previewPriceVariant } from './plan-pricing-preview.service';
import { PricingService } from './pricing.service';
import { TaxCalculationService } from './tax-calculation.service';
import { TaxRateConfigService } from './tax-rate-config.service';

describe('previewPriceVariant', () => {
  it('previews customer cloud prices with a chosen account, a flagged offer line or a required plan', () => {
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, { customerCloudAccountId: 'acc-1' })).toBe(
      'customer_cloud',
    );
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, {}, true)).toBe('customer_cloud');
    expect(previewPriceVariant({ customerCloudAccountMode: 'required' }, {})).toBe('customer_cloud');
  });

  it('keeps standard prices otherwise (prohibited plans ignore the flag and accounts)', () => {
    expect(previewPriceVariant({ customerCloudAccountMode: 'optional' }, {})).toBe('standard');
    expect(
      previewPriceVariant({ customerCloudAccountMode: 'prohibited' }, { customerCloudAccountId: 'acc-1' }, true),
    ).toBe('standard');
  });
});

describe('PlanPricingPreviewService first period', () => {
  afterEach(() => jest.useRealTimers());

  const previewAt = async (now: string, currency = 'EUR') => {
    jest.useFakeTimers().setSystemTime(new Date(`${now}T10:00:00`));

    const plan = {
      id: 'plan-1',
      basePrice: '31',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      serviceTypeId: null,
    };
    const service = new PlanPricingPreviewService(
      new PricingService(),
      new TaxCalculationService(new TaxRateConfigService()),
      { resolveForUser: jest.fn().mockResolvedValue({}) } as never,
      { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as never,
      {} as never,
      { monthlyBase: jest.fn() } as never,
      {} as never,
      {
        currencyForUser: jest.fn().mockResolvedValue(currency),
        planPrice: jest.fn().mockResolvedValue(62),
        addonBasePrices: jest.fn().mockResolvedValue(new Map()),
      } as never,
      {} as never,
    );

    return await service.preview('user-1', { planId: 'plan-1' });
  };

  it('tells what the days until the next billing date cost, in the currency of the order', async () => {
    const eur = await previewAt('2026-12-25');

    expect(eur.grandTotal).toBe(31);
    expect(eur.firstPeriod).toMatchObject({ days: 7, fullDays: 31, totalNet: 7 });
    expect((await previewAt('2026-12-25', 'USD')).firstPeriod).toMatchObject({ totalNet: 14 });
  });

  it('says nothing when the first period is a full one', async () => {
    expect((await previewAt('2027-01-01')).firstPeriod).toBeUndefined();
  });
});

describe('PlanPricingPreviewService base price', () => {
  it('asks for the price of exactly the selection the order would use', async () => {
    const plan = {
      id: 'plan-1',
      basePrice: '4',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      serviceTypeId: 'type-1',
      allowCustomerLocationSelection: true,
      allowCustomerServerTypeSelection: true,
      providerConfigDefaults: { serverType: 'cx23' },
    };
    const monthlyBase = jest.fn().mockResolvedValue(6);
    const service = Object.assign(Object.create(PlanPricingPreviewService.prototype), {
      serviceTypesRepository: { findByIdOrThrow: async () => ({ provider: 'hetzner', providerDefaults: {} }) },
      planPrices: { monthlyBase },
    });

    await expect(service.infrastructureBase(plan, { serverType: ' cx33 ', region: 'sin' })).resolves.toBe(6);
    expect(monthlyBase).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: 'hetzner', region: 'sin', serverType: 'cx33' }),
    );

    // Choices the plan does not allow are not priced: the plan's own selection is.
    await service.infrastructureBase(
      { ...plan, allowCustomerLocationSelection: false, allowCustomerServerTypeSelection: false },
      { serverType: 'cx33', region: 'sin' },
    );
    expect(monthlyBase).toHaveBeenLastCalledWith(expect.objectContaining({ region: null, serverType: 'cx23' }));
  });
});
