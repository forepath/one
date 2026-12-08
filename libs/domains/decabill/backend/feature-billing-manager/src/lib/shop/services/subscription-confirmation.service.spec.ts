import { ConflictException } from '@nestjs/common';

import { BillingIntervalType } from '../../entities/service-plan.entity';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { BillingScheduleService } from '../../services/billing-schedule.service';

import { SubscriptionConfirmationService } from './subscription-confirmation.service';

describe('SubscriptionConfirmationService', () => {
  const pending = {
    id: 's1',
    number: 'SUB-000001',
    userId: 'u1',
    planId: 'p1',
    status: SubscriptionStatus.PENDING_CONFIRMATION,
  };
  const plan = {
    id: 'p1',
    name: 'Fiber',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    billingDayOfMonth: 1,
    billInAdvance: true,
    inventoryArticles: [{ articleId: 'a1', quantity: 1, mode: 'lending' }],
  };
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
    transitionStatus: jest.fn(),
  };
  const periodCharges = { recordOpenPositionForPeriod: jest.fn() };
  const subscriptionService = { cancelUnconfirmed: jest.fn() };
  const subscriptionShop = {
    withReservationLock: jest.fn((fn: () => unknown) => fn()),
    onActivated: jest.fn(),
  };
  const notifications = { publishSubscription: jest.fn() };
  const subscriptionItems = {
    findBySubscription: jest.fn().mockResolvedValue([
      { id: 'item-billing', serviceTypeId: null, provisioningStatus: 'pending' },
      { id: 'item-server', serviceTypeId: 'st-1', provisioningStatus: 'pending' },
    ]),
    updateProvisioningStatus: jest.fn(),
  };
  const service = new SubscriptionConfirmationService(
    subscriptionsRepository as never,
    { findByIdOrThrow: jest.fn().mockResolvedValue(plan) } as never,
    new BillingScheduleService(),
    periodCharges as never,
    subscriptionService as never,
    subscriptionShop as never,
    notifications as never,
    { log: jest.fn() } as never,
    subscriptionItems as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    subscriptionsRepository.findByIdOrThrow
      .mockResolvedValueOnce(pending)
      .mockResolvedValue({ ...pending, status: SubscriptionStatus.ACTIVE });
    subscriptionsRepository.transitionStatus.mockResolvedValue(true);
  });

  it('starts the subscription: schedule, advance charge, article requests, webhook', async () => {
    const confirmed = await service.confirm('s1', 'admin1');

    expect(confirmed.status).toBe(SubscriptionStatus.ACTIVE);
    expect(subscriptionsRepository.transitionStatus).toHaveBeenCalledWith(
      's1',
      [SubscriptionStatus.PENDING_CONFIRMATION],
      expect.objectContaining({ status: SubscriptionStatus.ACTIVE, nextBillingAt: expect.any(Date) }),
    );
    expect(subscriptionShop.onActivated).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), plan);
    expect(periodCharges.recordOpenPositionForPeriod).toHaveBeenCalledTimes(1);
    expect(notifications.publishSubscription).toHaveBeenCalledWith('subscription.confirmed', confirmed, plan);
    // Billing-only items start with the confirmation; items with a service type are left to provisioning.
    expect(subscriptionItems.updateProvisioningStatus).toHaveBeenCalledTimes(1);
    expect(subscriptionItems.updateProvisioningStatus).toHaveBeenCalledWith('item-billing', 'active');
  });

  it('refuses a second decision', async () => {
    subscriptionsRepository.transitionStatus.mockResolvedValue(false);

    await expect(service.confirm('s1')).rejects.toBeInstanceOf(ConflictException);
    expect(subscriptionShop.onActivated).not.toHaveBeenCalled();

    subscriptionsRepository.findByIdOrThrow
      .mockReset()
      .mockResolvedValue({ ...pending, status: SubscriptionStatus.ACTIVE });
    await expect(service.decline('s1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('declines through the unconfirmed cancellation (reservation released)', async () => {
    subscriptionService.cancelUnconfirmed.mockResolvedValue({ ...pending, status: SubscriptionStatus.CANCELED });

    await service.decline('s1', 'admin1', ' Out of area ');

    expect(subscriptionService.cancelUnconfirmed).toHaveBeenCalledWith(
      pending,
      plan,
      'Out of area',
      'subscription.declined',
    );
  });
});
