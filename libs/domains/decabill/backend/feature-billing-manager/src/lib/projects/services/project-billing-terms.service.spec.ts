import { CatalogPriceTargetType } from '@decabill/tax-currency-api';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';

import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel } from '../entities/project.enums';

import { ProjectBillingTermsService, projectInBillingTerms } from './project-billing-terms.service';

function project(overrides: Partial<ProjectEntity> = {}): ProjectEntity {
  return {
    id: 'p1',
    userId: 'u1',
    currency: 'EUR',
    hourlyRateNet: 100,
    pricingModel: ProjectPricingModel.HOURLY,
    priceLimitNet: null,
    billedAmountNet: 0,
    travelPricePerKmNet: null,
    travelPricePerHourNet: null,
    billingCurrency: null,
    billingFxRate: null,
    billingFxRateDate: null,
    ...overrides,
  } as ProjectEntity;
}

describe('ProjectBillingTermsService', () => {
  const catalogPrices = { listForTargets: jest.fn() };
  const fx = { findRate: jest.fn() };
  const customerCurrency = { resolveMany: jest.fn() };
  let service: ProjectBillingTermsService;

  beforeEach(() => {
    jest.resetAllMocks();
    catalogPrices.listForTargets.mockResolvedValue(new Map());
    service = new ProjectBillingTermsService(catalogPrices as never, fx as never, customerCurrency as never);
  });

  it('keeps the base rates when the customer pays in the project currency (no rate lookup)', async () => {
    customerCurrency.resolveMany.mockResolvedValue(new Map([['u1', 'EUR']]));

    const terms = await service.resolve(project({ travelPricePerKmNet: 0.3 }));

    expect(terms).toMatchObject({
      currency: 'EUR',
      frozen: false,
      fxRate: 1,
      hourlyRateNet: 100,
      travelPricePerKmNet: 0.3,
    });
    expect(fx.findRate).not.toHaveBeenCalled();
    expect(catalogPrices.listForTargets).not.toHaveBeenCalled();
  });

  it('uses an explicit rate in the customer currency and converts the rest at the rate of the day', async () => {
    customerCurrency.resolveMany.mockResolvedValue(new Map([['u1', 'USD']]));
    fx.findRate.mockResolvedValue({ rate: 1.1, rateDate: '2026-12-09', source: 'ecb' });
    catalogPrices.listForTargets.mockImplementation(async (type: CatalogPriceTargetType) =>
      type === CatalogPriceTargetType.PROJECT_HOURLY_RATE
        ? new Map([['p1', [{ currency: 'USD', amount: 120 }]]])
        : new Map(),
    );

    const terms = await service.resolve(
      project({ travelPricePerHourNet: 50, pricingModel: ProjectPricingModel.CAPPED, priceLimitNet: 1000 }),
    );

    expect(fx.findRate).toHaveBeenCalledWith('USD', expect.any(String), 'EUR');
    expect(terms).toMatchObject({
      currency: 'USD',
      baseCurrency: 'EUR',
      frozen: false,
      fxRate: 1.1,
      hourlyRateNet: 120,
      travelPricePerHourNet: 55,
      travelPricePerKmNet: null,
      priceLimitNet: 1100,
    });
  });

  it('uses the frozen currency and rate after the first bill, whatever the customer uses today', async () => {
    const terms = await service.resolve(
      project({ billingCurrency: 'CHF', billingFxRate: '0.95000000', billingFxRateDate: '2026-11-01' }),
    );

    expect(customerCurrency.resolveMany).not.toHaveBeenCalled();
    expect(fx.findRate).not.toHaveBeenCalled();
    expect(terms).toMatchObject({
      currency: 'CHF',
      frozen: true,
      fxRate: 0.95,
      fxRateDate: '2026-11-01',
      hourlyRateNet: 95,
    });
  });

  it('throws 400 when no exchange rate exists before the first bill', async () => {
    customerCurrency.resolveMany.mockResolvedValue(new Map([['u1', 'JPY']]));
    fx.findRate.mockResolvedValue(null);

    await expect(service.resolve(project())).rejects.toBeInstanceOf(CurrencyPriceUnavailableException);

    const [result] = await service.resolveMany([project()]);

    expect(result).toEqual({ terms: null, currency: 'JPY' });
  });

  it('rounds converted rates to the decimals of the currency (JPY without decimals)', async () => {
    customerCurrency.resolveMany.mockResolvedValue(new Map([['u1', 'JPY']]));
    fx.findRate.mockResolvedValue({ rate: 162.345, rateDate: '2026-12-09', source: 'ecb' });

    const terms = await service.resolve(project({ hourlyRateNet: 99.5 }));

    expect(terms.hourlyRateNet).toBe(16153);
  });

  it('projectInBillingTerms returns a copy with the billing amounts and leaves the entity untouched', () => {
    const entity = project();
    const view = projectInBillingTerms(entity, {
      currency: 'USD',
      baseCurrency: 'EUR',
      frozen: false,
      fxRate: 1.1,
      fxRateDate: '2026-12-09',
      hourlyRateNet: 110,
      travelPricePerKmNet: null,
      travelPricePerHourNet: null,
      priceLimitNet: null,
      billedAmountNet: 0,
    });

    expect(view).toMatchObject({ id: 'p1', currency: 'USD', hourlyRateNet: 110 });
    expect(entity).toMatchObject({ currency: 'EUR', hourlyRateNet: 100 });
  });
});
