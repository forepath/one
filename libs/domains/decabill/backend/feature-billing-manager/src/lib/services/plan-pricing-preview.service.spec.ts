import { BadRequestException } from '@nestjs/common';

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
      { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn() } as never,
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

describe('PlanPricingPreviewService without a customer', () => {
  it('uses the tax of the issuer and the requested currency, never a customer profile', async () => {
    const resolveForUser = jest.fn();
    const currencyForUser = jest.fn();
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
      { resolveForUser, resolveIssuerDefault: jest.fn().mockResolvedValue({}) } as never,
      { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as never,
      {} as never,
      { assertServerTypeOffered: jest.fn(), monthlyBase: jest.fn() } as never,
      {} as never,
      {
        currencyForUser,
        planPrice: jest.fn().mockResolvedValue(62),
        addonBasePrices: jest.fn().mockResolvedValue(new Map()),
      } as never,
      {} as never,
    );

    await expect(service.previewAnonymous('EUR', { planId: 'plan-1' })).resolves.toMatchObject({ grandTotal: 31 });
    await expect(service.previewAnonymous('USD', { planId: 'plan-1' })).resolves.toMatchObject({ grandTotal: 62 });
    expect(resolveForUser).not.toHaveBeenCalled();
    expect(currencyForUser).not.toHaveBeenCalled();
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
      planPrices: { monthlyBase, assertServerTypeOffered: jest.fn() },
    });

    await expect(service.infrastructurePrice(plan, { serverType: ' cx33 ', region: 'sin' })).resolves.toMatchObject({
      regular: 6,
    });
    expect(monthlyBase).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: 'hetzner', region: 'sin', serverType: 'cx33' }),
    );

    // Choices the plan does not allow are not priced: the plan's own selection is.
    await service.infrastructurePrice(
      { ...plan, allowCustomerLocationSelection: false, allowCustomerServerTypeSelection: false },
      { serverType: 'cx33', region: 'sin' },
    );
    expect(monthlyBase).toHaveBeenLastCalledWith(expect.objectContaining({ region: null, serverType: 'cx23' }));
  });

  it('prices the own cloud account with its credentials, and with the platform when the account is gone', async () => {
    const monthlyBase = jest.fn().mockResolvedValue(20);
    const providerDefaultsOfOwnAccount = jest.fn().mockResolvedValue({ AWS: 'customer' });
    const service = new PlanPricingPreviewService(
      new PricingService(),
      new TaxCalculationService(new TaxRateConfigService()),
      { resolveForUser: jest.fn().mockResolvedValue({}) } as never,
      {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'plan-1',
          serviceTypeId: 'type-1',
          basePrice: '10',
          billingIntervalType: 'month',
          billingIntervalValue: 1,
          customerCloudAccountMode: 'optional',
          allowCustomerProviderSelection: true,
          allowedProviders: ['hetzner', 'aws'],
        }),
      } as never,
      {
        findByIdOrThrow: jest.fn().mockResolvedValue({
          id: 'type-1',
          allowedProviders: ['hetzner', 'aws'],
          providerDefaults: { PLATFORM: 'token' },
        }),
      } as never,
      { monthlyBase, assertServerTypeOffered: jest.fn() } as never,
      {
        orderProviderSupportsAddons: jest.fn().mockResolvedValue(true),
        resolveOrderAddonSelection: jest.fn().mockResolvedValue({ compatible: [], incompatible: [] }),
      } as never,
      { currencyForUser: jest.fn().mockResolvedValue('EUR') } as never,
      { expandPlanOrderAddons: jest.fn().mockResolvedValue({ addonIds: [], allowedIds: [] }) } as never,
      undefined,
      { providerDefaultsOfOwnAccount } as never,
    );
    const requestedConfig = { provider: 'aws', customerCloudAccountId: 'acc-1' };

    await service.preview('user-1', { planId: 'plan-1', requestedConfig });
    expect(providerDefaultsOfOwnAccount).toHaveBeenCalledWith({
      userId: 'user-1',
      accountId: 'acc-1',
      providerId: 'aws',
    });
    expect(monthlyBase).toHaveBeenLastCalledWith(expect.objectContaining({ providerDefaults: { AWS: 'customer' } }));

    providerDefaultsOfOwnAccount.mockRejectedValue(new BadRequestException('not found'));
    await service.preview('user-1', { planId: 'plan-1', requestedConfig });
    expect(monthlyBase).toHaveBeenLastCalledWith(expect.objectContaining({ providerDefaults: { PLATFORM: 'token' } }));
  });
});
