import { SubscriptionsOfPromotionsService } from './subscriptions-of-promotions.service';

describe('SubscriptionsOfPromotionsService', () => {
  const subscriptions = { findById: jest.fn(), findByIdOrThrow: jest.fn() };
  const plans = { findByIdOrThrow: jest.fn() };
  const pricing = { calculate: jest.fn().mockReturnValue({ totalPrice: 49.99 }) };
  const chargePeriods = { resolveChargePeriod: jest.fn() };
  const service = new SubscriptionsOfPromotionsService(
    subscriptions as never,
    plans as never,
    pricing as never,
    chargePeriods as never,
  );
  const subscription = { id: 'sub-1', planId: 'plan-1' };

  beforeEach(() => {
    subscriptions.findById.mockResolvedValue(null);
    subscriptions.findByIdOrThrow.mockResolvedValue(subscription);
    plans.findByIdOrThrow.mockResolvedValue({ id: 'plan-1' });
  });

  it('finds subscriptions', async () => {
    await expect(service.findById('sub-9')).resolves.toBeNull();
    await expect(service.findByIdOrThrow('sub-1')).resolves.toBe(subscription);
  });

  it('calculates the open charge with the price of the plan until now', async () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2026-02-01T00:00:00Z');

    chargePeriods.resolveChargePeriod.mockResolvedValue({ periodStart: start, periodEnd: end, baseAmount: 49.99 });

    await expect(service.findOpenChargePeriod('sub-1', 'plan-1')).resolves.toEqual({ start, end });
    expect(chargePeriods.resolveChargePeriod).toHaveBeenCalledWith(
      subscription,
      expect.objectContaining({ id: 'plan-1' }),
      49.99,
      { until: expect.any(Date) },
    );
  });

  it('answers null without anything to charge', async () => {
    chargePeriods.resolveChargePeriod.mockResolvedValue(null);

    await expect(service.findOpenChargePeriod('sub-1', 'plan-1')).resolves.toBeNull();
  });
});
