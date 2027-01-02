import { BadRequestException } from '@nestjs/common';

import { PricingService } from './pricing.service';
import { PublicDomainEndingsService } from './public-domain-endings.service';
import { StartRatesService } from './start-rates.service';

const plan = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: 'Domains',
  basePrice: '10',
  firstBasePrice: '5',
  marginPercent: '10',
  marginFixed: '1',
  setupFee: '2',
  billingIntervalType: 'year',
  billingIntervalValue: 1,
  autoRecalculatePriceDaily: true,
  serviceTypeId: 't1',
  serviceType: { allowedProviders: ['opensrs'], providerDefaults: {} },
  ...over,
});
const OFFERS = [
  { name: 'com', prices: { register: { regular: 10, first: 5 }, transfer: { regular: 10, first: 10 } } },
  { name: 'dev', prices: { register: { regular: 20, first: 20 } } },
];

jest.mock('@forepath/decabill/backend/util-contributor-host', () => ({
  ...jest.requireActual('@forepath/decabill/backend/util-contributor-host'),
  serviceKindOf: (type: { allowedProviders: string[] }) =>
    type.allowedProviders.includes('hetzner') ? 'server' : 'domain',
}));
jest.mock('../utils/provider-availability.utils', () => ({
  usablePlanProviders: (row: { usable?: string[] }) => row.usable ?? ['opensrs'],
}));

function setup(plans: object[], addons: Array<{ id: string; price: number | null }> = []) {
  const pricing = new PricingService();
  const listOffers = jest.fn(async (row: { offers?: unknown }) => row.offers ?? OFFERS);
  const service = new PublicDomainEndingsService(
    { findAllActiveWithServiceType: jest.fn(async () => plans) } as never,
    { forProvider: () => ({ listOffers }) } as never,
    {
      tenantDefaultCurrency: () => 'EUR',
      planPrices: async (rows: Array<{ plan: never; basePriceOverride?: number }>, currency: string) =>
        rows.map((row) =>
          currency === 'EUR' ? pricing.calculate(row.plan, row.basePriceOverride as number).totalPrice : null,
        ),
      addonBasePrices: async () => new Map(),
      addonPeriodPrice: (addon: { price: number | null }) => addon.price,
    } as never,
    new StartRatesService(pricing, { priceMany: async () => [null] } as never, {} as never),
    { expandPlanOrderAddons: async () => ({ allowedIds: [], addonIds: [] }) } as never,
    {
      orderProviderSupportsAddons: async () => true,
      resolveOrderAddonSelection: async () => ({ compatible: addons, incompatible: [] }),
    } as never,
    {
      computeLines: ([line]: Array<{ unitPriceNet: number }>) => ({
        totalGross: Math.round(line.unitPriceNet * 119) / 100,
      }),
    } as never,
    { resolveIssuerDefault: async () => ({ treatment: 'domestic', forceChargeNonEuIssuerEuB2b: false }) } as never,
  );

  return { service, listOffers };
}

describe('PublicDomainEndingsService', () => {
  it('prices every ending by its own cost with the margins of the plan', async () => {
    const [com, dev] = await setup([plan()]).service.list();

    expect(com).toEqual({
      ending: 'com',
      planId: 'p1',
      currency: 'EUR',
      billingIntervalType: 'year',
      billingIntervalValue: 1,
      registration: { net: 6.5, gross: 7.74 },
      transfer: { net: 12, gross: 14.28 },
      renewal: { net: 12, gross: 14.28 },
      setupFee: { net: 2, gross: 2.38 },
    });
    // The first price of the plan belongs to its cheapest ending.
    expect(dev).toMatchObject({ registration: { net: 23 }, transfer: null, renewal: { net: 23 } });
  });

  it('uses the prices of the plan when they are not recalculated', async () => {
    const [com, dev] = await setup([plan({ autoRecalculatePriceDaily: false })]).service.list('eur');

    expect(com).toMatchObject({ registration: { net: 6.5 }, renewal: { net: 12 } });
    expect(dev).toMatchObject({ registration: { net: 6.5 }, renewal: { net: 12 } });
  });

  it('shows the cheapest plan per ending', async () => {
    const cheap = plan({ id: 'p2', setupFee: null, offers: [OFFERS[0]] });
    const list = await setup([plan(), cheap]).service.list();

    expect(list.map(({ ending, planId }) => [ending, planId])).toEqual([
      ['com', 'p2'],
      ['dev', 'p1'],
    ]);
  });

  it('leaves out servers, plans for own accounts, unusable registrars and endings without a price', async () => {
    const t = setup([
      plan({ serviceType: { allowedProviders: ['hetzner'] } }),
      plan({ customerCloudAccountMode: 'required' }),
      plan({ usable: [] }),
    ]);

    await expect(t.service.list()).resolves.toEqual([]);
    expect(t.listOffers).not.toHaveBeenCalled();
    await expect(setup([plan()]).service.list('USD')).resolves.toEqual([]);
  });

  it('adds what every order of the plan contains', async () => {
    const [com] = await setup([plan()], [{ id: 'dns', price: 10 }]).service.list();

    expect(com).toMatchObject({ registration: { net: 16.5 }, transfer: { net: 22 }, renewal: { net: 22 } });
    await expect(setup([plan()], [{ id: 'dns', price: null }]).service.list()).resolves.toEqual([]);
  });

  it('refuses unknown currencies', async () => {
    await expect(setup([plan()]).service.list('XX1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup([plan()]).service.list(['EUR', 'USD'] as never)).resolves.toHaveLength(2);
  });
});
