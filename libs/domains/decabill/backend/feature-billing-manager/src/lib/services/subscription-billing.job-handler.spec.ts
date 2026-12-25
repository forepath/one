import { BillingIntervalType } from '../entities/service-plan.entity';

import { SubscriptionBillingJobHandler } from './subscription-billing.job-handler';

describe('SubscriptionBillingJobHandler', () => {
  const subscriptionsRepository = {
    findDueForBilling: jest.fn(),
    findByIdOrThrow: jest.fn(),
  } as any;
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  } as any;
  const subscriptionPeriodChargeService = {
    processDueBilling: jest.fn(),
  } as any;
  const handler = new SubscriptionBillingJobHandler(
    subscriptionsRepository,
    servicePlansRepository,
    subscriptionPeriodChargeService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('findDueSubscriptionIds returns ids from repository', async () => {
    subscriptionsRepository.findDueForBilling.mockResolvedValue([{ id: 'sub-1' }]);

    await expect(handler.findDueSubscriptionIds()).resolves.toEqual(['sub-1']);
  });

  it('processSubscription delegates to period charge service', async () => {
    const subscription = {
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      number: '123456',
      nextBillingAt: new Date('2026-06-01'),
    };
    const plan = {
      id: 'plan-1',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
    };

    subscriptionsRepository.findByIdOrThrow.mockResolvedValue(subscription);
    servicePlansRepository.findByIdOrThrow.mockResolvedValue(plan);

    await handler.processSubscription('sub-1');

    expect(subscriptionPeriodChargeService.processDueBilling).toHaveBeenCalledWith(subscription, plan);
  });
});
