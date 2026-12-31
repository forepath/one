import { CatalogPriceTargetType as T } from '../constants/catalog-price.constants';

import { StartRatesAdminService } from './start-rates-admin.service';

function setup() {
  const catalogPrices = {
    set: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined),
    deleteForTarget: jest.fn(async () => undefined),
  };
  const priceViews = {
    validateInput: jest.fn(),
    save: jest.fn(async () => undefined),
    forTarget: jest.fn(async () => ({ prices: [{ currency: 'USD', amount: 30 }] })),
  };
  const currencyPricing = { convert: jest.fn(async (amount: number) => ({ amount: amount / 2 })) };
  const pricing = {
    calculate: jest.fn((plan: { basePrice: string; marginFixed?: string }) => ({
      totalPrice: Number(plan.basePrice) + Number(plan.marginFixed ?? 0),
    })),
  };
  const service = new StartRatesAdminService(
    currencyPricing as never,
    catalogPrices as never,
    priceViews as never,
    pricing as never,
  );

  return { service, catalogPrices, priceViews, currencyPricing };
}

describe('StartRatesAdminService', () => {
  it('changes only what was sent; null removes a rate', async () => {
    const { service } = setup();
    const existing = { setupFee: '20', firstBasePrice: '5', baseCurrency: 'EUR' } as never;

    await expect(service.resolveColumns({ owner: 'plan', dto: {}, existing, baseCurrency: 'EUR' })).resolves.toEqual(
      {},
    );
    await expect(
      service.resolveColumns({
        owner: 'plan',
        dto: { setupFee: null, firstBasePrice: '0' },
        existing,
        baseCurrency: 'EUR',
      }),
    ).resolves.toEqual({
      setupFee: null,
      baseCurrencySetupFee: null,
      firstBasePrice: '0',
      baseCurrencyFirstBasePrice: null,
    });
  });

  it('stores another base currency as entered and derives EUR, also when only the currency changes', async () => {
    const { service } = setup();
    const columns = { setupFee: '10.0000', baseCurrencySetupFee: '20' };

    await expect(
      service.resolveColumns({ owner: 'addon', dto: { setupFee: '20' }, baseCurrency: 'USD' }),
    ).resolves.toEqual(columns);
    await expect(
      service.resolveColumns({
        owner: 'addon',
        dto: {},
        existing: { setupFee: '20', baseCurrency: 'EUR' } as never,
        baseCurrency: 'USD',
      }),
    ).resolves.toMatchObject(columns);
  });

  it('refuses negative amounts and rates on one-time plans', async () => {
    const { service } = setup();
    const resolve = (setupFee: string, billingIntervalType = 'month') =>
      service.resolveColumns({ owner: 'plan', dto: { setupFee }, baseCurrency: 'EUR', billingIntervalType });

    await expect(resolve('-1')).rejects.toMatchObject({ status: 400 });
    await expect(resolve('abc')).rejects.toMatchObject({ status: 400 });
    await expect(resolve('5', 'once')).rejects.toMatchObject({ status: 400 });
    await expect(
      service.resolveColumns({
        owner: 'plan',
        dto: {},
        existing: { setupFee: '5', baseCurrency: 'EUR' } as never,
        baseCurrency: 'EUR',
        billingIntervalType: 'once',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('keeps currency prices only for rates in use and fixes the price of the base currency with its margin', async () => {
    const { service, catalogPrices, priceViews } = setup();

    await service.syncPrices(
      'plan',
      {
        id: 'p1',
        baseCurrency: 'USD',
        baseCurrencyMarginFixed: '3',
        firstBasePrice: '2.5',
        baseCurrencyFirstBasePrice: '5',
        customerCloudSetupFee: '1',
        customerCloudPricingMode: 'standard',
      } as never,
      { firstPrices: [] },
      'USD',
    );

    expect(priceViews.save).toHaveBeenCalledTimes(1);
    expect(priceViews.save).toHaveBeenCalledWith(T.SERVICE_PLAN_FIRST, 'p1', [], 'USD');
    expect(catalogPrices.set).toHaveBeenCalledWith(T.SERVICE_PLAN_FIRST, 'p1', 'USD', 8);
    expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith(T.SERVICE_PLAN_SETUP, 'p1');
    // Customer cloud prices are not used while the plan has none of its own.
    expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith(T.SERVICE_PLAN_SETUP_CUSTOMER_CLOUD, 'p1');
  });

  it('returns every rate with its currency prices', async () => {
    await expect(setup().service.response('plan', { id: 'p1', setupFee: '20' } as never)).resolves.toMatchObject({
      setupFee: '20',
      setupFeePrices: [{ currency: 'USD', amount: 30 }],
      firstBasePrice: null,
      firstPrices: [],
    });
  });
});
