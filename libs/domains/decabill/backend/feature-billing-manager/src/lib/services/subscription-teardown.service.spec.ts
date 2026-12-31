import { SubscriptionStatus } from '../entities/subscription.entity';

import { SubscriptionTeardownService } from './subscription-teardown.service';

describe('SubscriptionTeardownService', () => {
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
  };
  const subscriptionItemsRepository = {
    findBySubscription: jest.fn(),
    clearProviderReference: jest.fn(),
    recordCustomerCloudTeardownFailure: jest.fn().mockResolvedValue(undefined),
    markLeftInCustomerCloud: jest.fn().mockResolvedValue(undefined),
  };
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const provisioningService = {
    deprovision: jest.fn(),
  };
  const openPositionsRepository = {
    create: jest.fn(),
    limitUnbilledPeriodCharges: jest.fn(),
    findUnbilledPeriodCharges: jest.fn(),
  };
  const hostnameReservationService = {
    releaseHostname: jest.fn(),
  };
  const serviceHostnameDnsService = {
    deleteHostnameRecord: jest.fn(),
  };
  const withdrawalRefundService = {
    applyProvisionedWithdrawalRefund: jest.fn(),
    refundSetupFees: jest.fn(),
    estimateRefundGross: jest.fn(),
  };
  const billingNotificationPublisher = {
    publishSubscription: jest.fn(),
    publish: jest.fn(),
  };
  const billingEmailPublisher = {
    publishSubscriptionCanceled: jest.fn(),
    publishSubscriptionWithdrawn: jest.fn(),
  };
  const addonLifecycleService = {
    teardownForSubscription: jest.fn().mockResolvedValue(undefined),
  };
  const chargePeriods = { nextChargeStart: jest.fn() };
  const serverTeardown = { deleteServer: jest.fn() };
  const subscriptionShop = { onEnded: jest.fn() };
  const scriptDeliveryService = { wipeForItem: jest.fn().mockResolvedValue(undefined) };
  const service = new SubscriptionTeardownService(
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    servicePlansRepository as never,
    provisioningService as never,
    openPositionsRepository as never,
    hostnameReservationService as never,
    serviceHostnameDnsService as never,
    withdrawalRefundService as never,
    billingNotificationPublisher as never,
    billingEmailPublisher as never,
    addonLifecycleService as never,
    serverTeardown as never,
    chargePeriods as never,
    subscriptionShop as never,
    undefined,
    scriptDeliveryService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);
    serverTeardown.deleteServer.mockResolvedValue(null);
    chargePeriods.nextChargeStart.mockResolvedValue(new Date('2020-01-01T00:00:00Z'));
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      number: 'SUB-001',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
    });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      id: 'plan-1',
      name: 'Plan',
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      billingIntervalType: 'month',
    });
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        id: 'item-1',
        hostname: 'awesome-armadillo-abc12',
        providerReference: 'srv-1',
        serviceType: { provider: 'hetzner' },
      },
    ]);
    provisioningService.deprovision.mockResolvedValue(undefined);
    subscriptionItemsRepository.clearProviderReference.mockResolvedValue(undefined);
    openPositionsRepository.create.mockResolvedValue(undefined);
    hostnameReservationService.releaseHostname.mockResolvedValue(undefined);
    serviceHostnameDnsService.deleteHostnameRecord.mockResolvedValue(undefined);
    subscriptionsRepository.update.mockResolvedValue({ id: 'sub-1', status: SubscriptionStatus.CANCELED });
  });

  it('deprovisions items, records open position, and cancels subscription', async () => {
    await service.teardownImmediate('sub-1');

    expect(serviceHostnameDnsService.deleteHostnameRecord).toHaveBeenCalledWith(
      expect.objectContaining({ hostname: 'awesome-armadillo-abc12' }),
    );
    expect(hostnameReservationService.releaseHostname).toHaveBeenCalledWith('item-1');
    expect(serverTeardown.deleteServer).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      expect.objectContaining({ id: 'item-1', providerReference: 'srv-1' }),
    );
    expect(scriptDeliveryService.wipeForItem).toHaveBeenCalledWith('item-1');
    expect(openPositionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        skipIfNoBillableAmount: true,
      }),
    );
    expect(subscriptionsRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({ status: SubscriptionStatus.CANCELED }),
    );
    expect(billingNotificationPublisher.publishSubscription).toHaveBeenCalledWith(
      'subscription.canceled',
      expect.objectContaining({ id: 'sub-1' }),
      expect.objectContaining({ id: 'plan-1' }),
    );
    expect(billingEmailPublisher.publishSubscriptionCanceled).toHaveBeenCalled();
  });

  it('keeps paid deliveries at a regular end and releases everything after a statutory withdrawal', async () => {
    await service.teardownImmediate('sub-1');
    expect(subscriptionShop.onEnded).toHaveBeenLastCalledWith(expect.anything(), { releaseAll: false });

    await service.teardownImmediate('sub-1', { withdrawn: true, billUntil: new Date('2024-06-01T12:00:00Z') });
    expect(subscriptionShop.onEnded).toHaveBeenLastCalledWith(expect.anything(), { releaseAll: true });
  });

  it('marks withdrawnAt when withdrawn option is set', async () => {
    const billUntil = new Date('2024-06-01T12:00:00Z');

    await service.teardownImmediate('sub-1', { withdrawn: true, billUntil });

    expect(openPositionsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Subscription SUB-001 (withdrawn)',
        billUntil,
      }),
    );
    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
      status: SubscriptionStatus.CANCELED,
      withdrawnAt: billUntil,
    });
    expect(billingEmailPublisher.publishSubscriptionCanceled).not.toHaveBeenCalled();
    expect(billingEmailPublisher.publishSubscriptionWithdrawn).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      'Plan',
    );
  });

  it('fails before anything is removed when the final charge cannot be recorded, so the job runs again', async () => {
    openPositionsRepository.create.mockRejectedValueOnce(new Error('db down'));

    await expect(service.teardownImmediate('sub-1')).rejects.toThrow('db down');
    expect(addonLifecycleService.teardownForSubscription).not.toHaveBeenCalled();
    expect(serverTeardown.deleteServer).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('a repeated job does not charge the same time twice', async () => {
    const billUntil = new Date('2024-06-01T00:00:00Z');

    chargePeriods.nextChargeStart.mockResolvedValue(billUntil);
    await service.teardownImmediate('sub-1', { billUntil });

    expect(openPositionsRepository.create).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', { status: SubscriptionStatus.CANCELED });
  });

  it('skips open position when skipOpenPosition is true', async () => {
    await service.teardownImmediate('sub-1', { skipOpenPosition: true });

    expect(openPositionsRepository.create).not.toHaveBeenCalled();
  });

  describe('processWithdrawal', () => {
    it('billed afterwards: charges the used time, nothing was paid in advance to give back', async () => {
      const withdrawnAt = new Date('2024-06-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'withdrawal_period',
      });
      withdrawalRefundService.applyProvisionedWithdrawalRefund.mockResolvedValue({
        paymentRefundStatus: 'not_applicable',
      });

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Subscription SUB-001 (withdrawn)', billUntil: withdrawnAt }),
      );
      expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
        status: SubscriptionStatus.CANCELED,
        withdrawnAt,
      });
    });

    it('shrinks unbilled advance debt and skips teardown open position', async () => {
      const withdrawnAt = new Date('2024-06-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'withdrawal_period',
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([{ id: 'pos-1' }]);

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.limitUnbilledPeriodCharges).toHaveBeenCalledWith('sub-1', withdrawnAt);
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });

    it('credits billable invoice for advance when no unbilled open position remains', async () => {
      const withdrawnAt = new Date('2024-06-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'withdrawal_period',
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub-1' }),
        withdrawnAt,
        false,
      );
      expect(openPositionsRepository.limitUnbilledPeriodCharges).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });

    it('gives an invoiced period back in full when the service was never delivered', async () => {
      const withdrawnAt = new Date('2024-06-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'unprovisioned',
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub-1' }),
        withdrawnAt,
        true,
      );
      expect(openPositionsRepository.limitUnbilledPeriodCharges).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });

    it('gives the price of a delivered one-time plan back', async () => {
      const withdrawnAt = new Date('2024-06-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'withdrawal_period',
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'once',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub-1' }),
        withdrawnAt,
        true,
      );
      expect(openPositionsRepository.limitUnbilledPeriodCharges).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });

    it('skips refund and open position when phase is unprovisioned', async () => {
      const withdrawnAt = new Date('2024-06-02T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'unprovisioned',
      });

      await service.processWithdrawal('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
      expect(subscriptionsRepository.update).toHaveBeenCalledWith('sub-1', {
        status: SubscriptionStatus.CANCELED,
        withdrawnAt,
      });
    });

    it('shrinks unbilled advance debt even when phase is unprovisioned', async () => {
      const withdrawnAt = new Date('2024-06-02T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_WITHDRAWAL,
        withdrawnAt,
        withdrawPhase: 'unprovisioned',
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([{ id: 'pos-1' }]);

      await service.processWithdrawal('sub-1');

      expect(openPositionsRepository.limitUnbilledPeriodCharges).toHaveBeenCalledWith('sub-1', withdrawnAt);
      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('processInstantCancel', () => {
    it('bills used time via open position for arrear plans', async () => {
      const instantCanceledAt = new Date('2024-07-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
        instantRemoval: true,
        instantCanceledAt,
      });

      await service.processInstantCancel('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Subscription SUB-001',
          billUntil: instantCanceledAt,
        }),
      );
      expect(billingEmailPublisher.publishSubscriptionCanceled).toHaveBeenCalled();
      expect(billingEmailPublisher.publishSubscriptionWithdrawn).not.toHaveBeenCalled();
    });

    it('shrinks unbilled advance debt and skips teardown open position', async () => {
      const instantCanceledAt = new Date('2024-07-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
        instantRemoval: true,
        instantCanceledAt,
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([{ id: 'pos-1' }]);

      await service.processInstantCancel('sub-1');

      expect(openPositionsRepository.limitUnbilledPeriodCharges).toHaveBeenCalledWith('sub-1', instantCanceledAt);
      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).not.toHaveBeenCalled();
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
      expect(billingEmailPublisher.publishSubscriptionCanceled).toHaveBeenCalled();
    });

    it('refunds prepaid invoice like withdrawal when no unbilled open position remains', async () => {
      const instantCanceledAt = new Date('2024-07-01T12:00:00Z');

      subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'sub-1',
        number: 'SUB-001',
        userId: 'user-1',
        planId: 'plan-1',
        status: SubscriptionStatus.PENDING_INSTANT_CANCEL,
        instantRemoval: true,
        instantCanceledAt,
      });
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        name: 'Advance Plan',
        billInAdvance: true,
        autoRecalculatePriceDaily: false,
        billingIntervalType: 'year',
      });
      openPositionsRepository.findUnbilledPeriodCharges.mockResolvedValue([]);
      withdrawalRefundService.applyProvisionedWithdrawalRefund.mockResolvedValue({
        paymentRefundStatus: 'succeeded',
      });

      await service.processInstantCancel('sub-1');

      expect(withdrawalRefundService.applyProvisionedWithdrawalRefund).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'sub-1' }),
        instantCanceledAt,
      );
      expect(openPositionsRepository.create).not.toHaveBeenCalled();
      expect(billingEmailPublisher.publishSubscriptionCanceled).toHaveBeenCalled();
      expect(billingEmailPublisher.publishSubscriptionWithdrawn).not.toHaveBeenCalled();
    });
  });

  it('ends the subscription although the server could not be deleted', async () => {
    for (const outcome of [Promise.resolve('401'), Promise.reject(new Error('database down'))]) {
      subscriptionsRepository.update.mockClear();
      serverTeardown.deleteServer.mockReturnValueOnce(outcome);

      await service.teardownImmediate('sub-1');

      expect(subscriptionsRepository.update).toHaveBeenCalledWith(
        'sub-1',
        expect.objectContaining({ status: SubscriptionStatus.CANCELED }),
      );
    }
  });

  describe('customer cloud services', () => {
    const cloudCredentials = { credentialsFor: jest.fn(async () => ({ apiToken: 'customer', strict: true })) };
    const cloudAccountNotices = { serverLeftInCustomerCloud: jest.fn().mockResolvedValue(undefined) };
    const cloudService = new SubscriptionTeardownService(
      subscriptionsRepository as never,
      subscriptionItemsRepository as never,
      servicePlansRepository as never,
      provisioningService as never,
      openPositionsRepository as never,
      hostnameReservationService as never,
      serviceHostnameDnsService as never,
      withdrawalRefundService as never,
      billingNotificationPublisher as never,
      billingEmailPublisher as never,
      addonLifecycleService as never,
      serverTeardown as never,
      chargePeriods as never,
      subscriptionShop as never,
      undefined,
      scriptDeliveryService as never,
      undefined,
      undefined,
      undefined,
      cloudCredentials as never,
      cloudAccountNotices as never,
    );

    beforeEach(() => {
      cloudService.customerCloudTeardownBackoffMs = 0;
      subscriptionItemsRepository.findBySubscription.mockResolvedValue([
        {
          id: 'item-1',
          providerReference: 'srv-1',
          customerCloudAccountId: 'acc-1',
          customerCloudTeardownAttempts: 0,
          serviceType: { provider: 'hetzner' },
        },
      ]);
    });

    it('deletes the server with the customer account credentials', async () => {
      await cloudService.teardownImmediate('sub-1');

      expect(provisioningService.deprovision).toHaveBeenCalledWith('hetzner', 'srv-1', {
        apiToken: 'customer',
        strict: true,
      });
      expect(serverTeardown.deleteServer).not.toHaveBeenCalled();
      expect(subscriptionItemsRepository.markLeftInCustomerCloud).not.toHaveBeenCalled();
    });

    it('retries, then ends the subscription and leaves the server in the customer cloud', async () => {
      provisioningService.deprovision.mockRejectedValue(new Error('401 unauthorized'));

      await cloudService.teardownImmediate('sub-1');

      expect(provisioningService.deprovision).toHaveBeenCalledTimes(3);
      expect(subscriptionItemsRepository.recordCustomerCloudTeardownFailure).toHaveBeenLastCalledWith('item-1', 3);
      expect(subscriptionItemsRepository.markLeftInCustomerCloud).toHaveBeenCalledWith('item-1', expect.any(Date));
      expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
        'subscription.service.left_in_customer_cloud',
        expect.objectContaining({ itemId: 'item-1', customerCloudAccountId: 'acc-1' }),
        'user-1',
      );
      expect(cloudAccountNotices.serverLeftInCustomerCloud).toHaveBeenCalled();
      expect(subscriptionsRepository.update).toHaveBeenCalledWith(
        'sub-1',
        expect.objectContaining({ status: SubscriptionStatus.CANCELED }),
      );
    });
  });

  it('gives money back only while no invoice of the customer is being created', async () => {
    const steps: string[] = [];
    const lock = {
      run: jest.fn(async (userId: string, settle: () => Promise<void>) => {
        steps.push(`locked ${userId}`);
        await settle();
        steps.push('released');
      }),
    };

    Object.assign(service, { billingLock: lock });
    withdrawalRefundService.applyProvisionedWithdrawalRefund.mockImplementation(async () => {
      steps.push('credit');
    });
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', billInAdvance: true });

    await service.processInstantCancel('sub-1');

    Object.assign(service, { billingLock: undefined });
    expect(steps).toEqual(['locked user-1', 'credit', 'released']);
  });
});
