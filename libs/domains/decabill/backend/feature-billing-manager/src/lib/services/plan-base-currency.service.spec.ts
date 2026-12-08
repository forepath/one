import { BadRequestException } from '@nestjs/common';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';

import { PlanBaseCurrencyService } from './plan-base-currency.service';
import { PricingService } from './pricing.service';

describe('PlanBaseCurrencyService', () => {
  const currencyPricing = {
    convert: jest.fn(async (amount: number) => ({
      amount: Math.round(amount * 0.9 * 10_000) / 10_000,
      currency: 'EUR',
    })),
  };
  const catalogPrices = { set: jest.fn() };
  const service = new PlanBaseCurrencyService(currencyPricing as never, catalogPrices as never, new PricingService());

  beforeEach(() => jest.clearAllMocks());

  it('keeps EUR plans unchanged', async () => {
    await expect(service.resolve({ basePrice: '10', marginFixed: '1' })).resolves.toEqual({
      baseCurrency: 'EUR',
      basePrice: '10',
      marginFixed: '1',
      baseCurrencyBasePrice: null,
      baseCurrencyMarginFixed: null,
    });
    expect(currencyPricing.convert).not.toHaveBeenCalled();
  });

  it('derives the canonical EUR columns from a non-EUR base currency', async () => {
    await expect(service.resolve({ baseCurrency: 'usd', basePrice: '100', marginFixed: '10' })).resolves.toEqual({
      baseCurrency: 'USD',
      basePrice: '90.0000',
      marginFixed: '9.0000',
      baseCurrencyBasePrice: '100',
      baseCurrencyMarginFixed: '10',
    });
    expect(currencyPricing.convert).toHaveBeenCalledWith(100, 'USD', 'EUR', CatalogPriceTargetType.SERVICE_PLAN);
  });

  it('keeps provider-priced plans in EUR and needs a base price', async () => {
    await expect(
      service.resolve({ baseCurrency: 'USD', basePrice: '1', allowCustomerServerTypeSelection: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.resolve({ baseCurrency: 'USD', basePrice: '1', autoRecalculatePriceDaily: true }),
    ).rejects.toThrow('Plans priced by the provider stay in EUR');
    await expect(service.resolve({ baseCurrency: 'USD' })).rejects.toThrow('A base price in USD is required');
  });

  it('stores the customer price in the base currency as managed explicit price', async () => {
    await service.syncManagedPrice({
      id: 'p1',
      baseCurrency: 'USD',
      baseCurrencyBasePrice: '100',
      baseCurrencyMarginFixed: '5',
      marginPercent: '10',
    } as never);

    expect(catalogPrices.set).toHaveBeenCalledWith(CatalogPriceTargetType.SERVICE_PLAN, 'p1', 'USD', 115);

    await service.syncManagedPrice({ id: 'p2', baseCurrency: 'EUR' } as never);
    expect(catalogPrices.set).toHaveBeenCalledTimes(1);
  });

  it('resolves addon base prices like plans', async () => {
    await expect(service.resolveAddon({ basePrice: '5' })).resolves.toEqual({
      baseCurrency: 'EUR',
      basePrice: '5',
      baseCurrencyBasePrice: null,
    });
    await expect(service.resolveAddon({ baseCurrency: 'CHF', basePrice: '10' })).resolves.toEqual({
      baseCurrency: 'CHF',
      basePrice: '9.0000',
      baseCurrencyBasePrice: '10',
    });
    await expect(service.resolveAddon({ baseCurrency: 'CHF' })).rejects.toThrow('A base price in CHF is required');

    await service.syncAddonManagedPrice({ id: 'a1', baseCurrency: 'CHF', baseCurrencyBasePrice: '10' });
    expect(catalogPrices.set).toHaveBeenCalledWith(CatalogPriceTargetType.ADDON, 'a1', 'CHF', 10);
  });
});
