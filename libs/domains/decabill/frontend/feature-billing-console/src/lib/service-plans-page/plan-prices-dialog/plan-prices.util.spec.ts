import type {
  ServicePlanPriceChange,
  ServicePlanPriceVariant,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { lastPriceRun, planPriceRows, subscriptionPriceRows } from './plan-prices.util';

const stored = (over: Partial<ServicePlanPriceVariant>): ServicePlanPriceVariant => ({
  providerId: 'aws',
  region: 'eu-central-1',
  serverType: 't3.small',
  basePrice: 20,
  periodPrice: 25,
  providerPrice: 22,
  providerCurrency: 'USD',
  isAvailable: true,
  isOrderable: true,
  runDate: '2026-12-24',
  ...over,
});
const change = {
  planId: 'p1',
  planName: 'Server',
  oldBasePrice: 20,
  newBasePrice: 21,
  oldPeriodPriceNet: 25,
  newPeriodPriceNet: 26,
  variants: [
    {
      providerId: 'aws',
      region: 'eu-central-1',
      serverType: 't3.small',
      oldBasePrice: 20,
      newBasePrice: 21,
      isAvailable: true,
      isOrderable: true,
    },
    {
      providerId: 'aws',
      region: 'eu-central-1',
      serverType: 't3.medium',
      oldBasePrice: null,
      newBasePrice: 40,
      isAvailable: true,
      isOrderable: true,
    },
  ],
  subscriptions: [
    { subscriptionId: 's1', subscriptionNumber: 'SUB-1', currency: 'USD', oldPeriodPriceNet: 1, newPeriodPriceNet: 2 },
  ],
} satisfies ServicePlanPriceChange;

describe('plan-prices.util', () => {
  it('joins stored prices with the next run and appends new variants', () => {
    const rows = planPriceRows(
      [stored({}), stored({ serverType: 't2.micro', basePrice: 5, isOrderable: false })],
      change,
    );

    expect(rows.map((row) => [row.serverType, row.basePrice, row.nextBasePrice])).toEqual([
      ['t2.micro', 5, null],
      ['t3.small', 20, 21],
      ['t3.medium', null, 40],
    ]);
    expect(planPriceRows([], null)).toEqual([]);
  });

  it('reports the latest run date', () => {
    expect(lastPriceRun([])).toBeNull();
    expect(lastPriceRun([stored({}), stored({ runDate: '2026-12-25' })])).toBe('2026-12-25');
  });

  it('lists the affected subscriptions with their plan', () => {
    expect(subscriptionPriceRows([change])).toEqual([
      { id: 's1', planName: 'Server', subscriptionNumber: 'SUB-1', currency: 'USD', oldPrice: 1, newPrice: 2 },
    ]);
  });
});
