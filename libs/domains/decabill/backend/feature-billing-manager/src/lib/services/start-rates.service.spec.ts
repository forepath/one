import { PricingService } from './pricing.service';
import { StartRatesService } from './start-rates.service';

describe('StartRatesService', () => {
  const priceMany = jest.fn();
  const service = new StartRatesService(new PricingService(), { priceMany } as never, {} as never);
  const plan = {
    id: 'plan-1',
    basePrice: '10',
    marginPercent: '10',
    marginFixed: '1',
    billingIntervalType: 'month',
    billingIntervalValue: 1,
    setupFee: '25',
    firstBasePrice: '5',
  } as never;
  const addon = {
    id: 'addon-1',
    setupFee: '3',
    firstBasePrice: '1',
    priceIntervalType: 'month',
    priceIntervalValue: 1,
  } as never;

  beforeEach(() => priceMany.mockReset());

  it('adds the margins to the first price, not to the setup fee', async () => {
    expect(await service.plan(plan)).toEqual({ setupNet: 25, firstPeriodNet: 6.5 });
  });

  it('keeps the difference to the regular price for other server types', async () => {
    // Regular 30 + 10 % + 1 = 34; the first interval has a base price that is 5 lower.
    expect((await service.plan(plan, { eurBase: 30 })).firstPeriodNet).toBeCloseTo(28.5, 6);
    expect((await service.plan(plan, { eurBase: 2 })).firstPeriodNet).toBe(1);
  });

  it('takes a known first cost over the first price of the plan, also when it equals the regular one', async () => {
    expect((await service.plan(plan, { eurBase: 30, eurFirstBase: 20 })).firstPeriodNet).toBe(23);
    expect((await service.plan(plan, { eurBase: 30, eurFirstBase: 30 })).firstPeriodNet).toBeNull();
  });

  it('has none without amounts, for one-time plans and for a setup fee of zero', async () => {
    const none = { setupNet: null, firstPeriodNet: null };

    expect(await service.plan({ ...(plan as object), setupFee: null, firstBasePrice: null } as never)).toEqual(none);
    expect(await service.plan({ ...(plan as object), billingIntervalType: 'once' } as never)).toEqual(none);
    expect((await service.plan({ ...(plan as object), setupFee: '0' } as never)).setupNet).toBeNull();
  });

  it('uses explicit prices of a currency first, else the frozen rate, and refuses without both', async () => {
    priceMany.mockResolvedValueOnce([{ amount: 30, source: 'explicit' }]).mockResolvedValueOnce([null]);
    expect(await service.plan(plan, { currency: 'USD', rate: 1.1 })).toEqual({ setupNet: 30, firstPeriodNet: 7.15 });

    priceMany.mockResolvedValue([null]);
    await expect(service.plan(plan, { currency: 'USD' })).rejects.toThrow();
    expect(await service.plan(plan, { currency: 'USD', allowMissing: true })).toEqual({
      setupNet: null,
      firstPeriodNet: null,
    });
  });

  it('adds up an order; items without a first price count with their regular one', async () => {
    const order = { plan, addons: [addon], currency: 'EUR' };
    const regular = { plan: 12, addons: [{ addonId: 'addon-1', periodPrice: 2 }] };

    expect(await service.orderTotals({ ...order, regular })).toMatchObject({
      setupNet: 28,
      firstNet: 7.5,
      regularNet: 14,
    });
    expect(
      await service.orderTotals({
        ...order,
        addons: [{ ...(addon as object), firstBasePrice: null, setupFee: null } as never],
        regular,
        planRates: { setupNet: null, firstPeriodNet: null },
      }),
    ).toMatchObject({ setupNet: 0, firstNet: null, regularNet: 14 });
  });
});
