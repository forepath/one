import { BillingIntervalType } from '../entities/service-plan.entity';

import { BillingScheduleService } from './billing-schedule.service';
import { SubscriptionPeriodChargeService } from './subscription-period-charge.service';

describe('SubscriptionPeriodChargeService', () => {
  const openPositionsRepository = {
    create: jest.fn(),
    findUnbilledPeriodCharges: jest.fn(),
    extendUnbilled: jest.fn(),
  };
  const chargePeriods = { nextChargeStart: jest.fn() };
  const subscriptionsRepository = {
    update: jest.fn(),
  };
  const billingScheduleService = new BillingScheduleService();
  const billingNotificationPublisher = {
    publishPeriodCharged: jest.fn(),
    publishSubscription: jest.fn(),
  };
  const meterBillingService = {
    buildMeterChargeLines: jest.fn().mockResolvedValue([]),
  };
  const service = new SubscriptionPeriodChargeService(
    openPositionsRepository as never,
    subscriptionsRepository as never,
    billingScheduleService,
    billingNotificationPublisher as never,
    meterBillingService as never,
    chargePeriods as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);
    chargePeriods.nextChargeStart.mockResolvedValue(new Date('2025-01-01T00:00:00Z'));
  });

  it('records an open position and publishes period_charged', async () => {
    const subscription = {
      id: 'sub-1',
      userId: 'user-1',
      number: '100',
      planId: 'plan-1',
    } as never;
    const plan = { billInAdvance: true, billingIntervalType: BillingIntervalType.YEAR };
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2027-01-01T00:00:00Z');

    await service.recordOpenPositionForPeriod(subscription, plan, end, start, end);

    expect(openPositionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        billUntil: end,
        skipIfNoBillableAmount: true,
      }),
    );
    expect(billingNotificationPublisher.publishPeriodCharged).toHaveBeenCalled();
  });

  it('open positions carry the subscription currency (EUR rows keep the column default)', async () => {
    const plan = { billInAdvance: true, billingIntervalType: BillingIntervalType.YEAR };
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2027-01-01T00:00:00Z');

    await service.recordOpenPositionForPeriod(
      { id: 'sub-1', userId: 'user-1', number: '100', currency: 'USD' } as never,
      plan,
      end,
      start,
      end,
    );
    await service.recordOpenPositionForPeriod(
      { id: 'sub-2', userId: 'user-1', number: '101', currency: 'EUR' } as never,
      plan,
      end,
      start,
      end,
    );

    expect(openPositionsRepository.create).toHaveBeenNthCalledWith(1, {
      subscriptionId: 'sub-1',
      userId: 'user-1',
      description: 'Subscription 100',
      billFrom: start,
      billUntil: end,
      skipIfNoBillableAmount: true,
      currency: 'USD',
    });
    expect(openPositionsRepository.create).toHaveBeenNthCalledWith(2, {
      subscriptionId: 'sub-2',
      userId: 'user-1',
      description: 'Subscription 101',
      billFrom: start,
      billUntil: end,
      skipIfNoBillableAmount: true,
    });
  });

  it('arrear due billing uses previous nextBillingAt as billUntil', async () => {
    const nextBillingAt = new Date('2026-02-01T00:00:00Z');
    const subscription = {
      id: 'sub-1',
      userId: 'user-1',
      number: '100',
      planId: 'plan-1',
      nextBillingAt,
      currentPeriodStart: new Date('2026-01-01T00:00:00Z'),
      createdAt: new Date('2026-01-01T00:00:00Z'),
    } as never;
    const plan = {
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billingDayOfMonth: 1,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
    } as never;

    subscriptionsRepository.update.mockResolvedValue({ id: 'sub-1' });

    await service.processDueBilling(subscription, plan);

    expect(openPositionsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ billUntil: nextBillingAt }));
    expect(subscriptionsRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({
        currentPeriodStart: nextBillingAt,
      }),
    );
    expect(billingNotificationPublisher.publishSubscription).toHaveBeenCalledWith(
      'subscription.updated',
      expect.anything(),
      plan,
    );
  });

  it('arrear late billing advances from nextBillingAt not wall-clock now', async () => {
    const nextBillingAt = new Date('2026-02-01T00:00:00Z');
    const subscription = {
      id: 'sub-1',
      userId: 'user-1',
      number: '100',
      planId: 'plan-1',
      nextBillingAt,
      currentPeriodStart: new Date('2026-01-01T00:00:00Z'),
      createdAt: new Date('2026-01-01T00:00:00Z'),
    } as never;
    const plan = {
      billingIntervalType: BillingIntervalType.HOUR,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
    } as never;

    subscriptionsRepository.update.mockResolvedValue({ id: 'sub-1' });
    const calculateScheduleSpy = jest.spyOn(billingScheduleService, 'calculateSchedule');

    await service.processDueBilling(subscription, plan);

    expect(calculateScheduleSpy).toHaveBeenCalledWith(BillingIntervalType.HOUR, 1, undefined, nextBillingAt);
    expect(subscriptionsRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({
        currentPeriodStart: nextBillingAt,
        currentPeriodEnd: new Date('2026-02-01T01:00:00Z'),
        nextBillingAt: new Date('2026-02-01T01:00:00Z'),
      }),
    );

    calculateScheduleSpy.mockRestore();
  });

  it('advance due billing uses new period end as billUntil', async () => {
    const subscription = {
      id: 'sub-1',
      userId: 'user-1',
      number: '100',
      planId: 'plan-1',
      nextBillingAt: new Date('2026-01-01T00:00:00Z'),
      currentPeriodStart: new Date('2025-01-01T00:00:00Z'),
      createdAt: new Date('2025-01-01T00:00:00Z'),
    } as never;
    const plan = {
      billingIntervalType: BillingIntervalType.YEAR,
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      billInAdvance: true,
      autoRecalculatePriceDaily: false,
    } as never;

    subscriptionsRepository.update.mockResolvedValue({ id: 'sub-1' });

    await service.processDueBilling(subscription, plan);

    const created = openPositionsRepository.create.mock.calls[0][0];

    expect(created.billUntil).toBeInstanceOf(Date);
    expect(created.billUntil.getUTCFullYear()).toBeGreaterThanOrEqual(2026);
  });

  describe('periods that wait for their invoice', () => {
    const at = (day: string) => new Date(`${day}T10:00:00`);
    const plan = {
      billInAdvance: false,
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
    } as never;
    const subscription = { id: 'sub-1', userId: 'user-1', number: '100', nextBillingAt: at('2026-02-01') } as never;

    beforeEach(() => {
      chargePeriods.nextChargeStart.mockResolvedValue(at('2026-01-01'));
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([
        { id: 'pos-1', billUntil: at('2026-01-01') },
      ]);
      subscriptionsRepository.update.mockResolvedValue({ id: 'sub-1', userId: 'user-1', number: '100' });
      jest.useFakeTimers().setSystemTime(at('2026-02-02'));
    });

    afterEach(() => jest.useRealTimers());

    it('share one position', async () => {
      openPositionsRepository.extendUnbilled.mockResolvedValue(true);
      await service.processDueBilling(subscription, plan);

      expect(openPositionsRepository.extendUnbilled).toHaveBeenCalledWith('pos-1', at('2026-01-01'), at('2026-02-01'));
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });

    it('get their own position when the waiting one was invoiced in the meantime', async () => {
      openPositionsRepository.extendUnbilled.mockResolvedValue(false);
      await service.processDueBilling(subscription, plan);

      expect(openPositionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ billFrom: at('2026-01-01'), billUntil: at('2026-02-01') }),
      );
    });

    it('are not recorded twice when only the schedule was not advanced', async () => {
      chargePeriods.nextChargeStart.mockResolvedValue(at('2026-02-01'));
      await service.processDueBilling(subscription, plan);

      expect(openPositionsRepository.create).not.toHaveBeenCalled();
      expect(openPositionsRepository.extendUnbilled).not.toHaveBeenCalled();
      expect(subscriptionsRepository.update).toHaveBeenCalledTimes(1);
    });

    it('nothing happens before the due date', async () => {
      jest.setSystemTime(at('2026-01-31'));
      await service.processDueBilling(subscription, plan);

      expect(subscriptionsRepository.update).not.toHaveBeenCalled();
    });
  });
});
