import { BillingAdminService } from './billing-admin.service';

describe('BillingAdminService', () => {
  const subscriptionsRepository = {
    countAll: jest.fn(),
    countByStatus: jest.fn(),
    findAllForAdmin: jest.fn(),
    findByIdOrThrow: jest.fn(),
  };
  const invoicesRepository = { findGlobalOpenOverdueSummary: jest.fn() };
  const openPositionsRepository = { findDistinctUserIdsWithUnbilled: jest.fn() };
  const invoiceCreationService = { getUnbilledTotalsForUser: jest.fn() };
  const subscriptionService = {
    listSubscriptions: jest.fn(),
    mapManyToResponses: jest.fn(),
    cancelSubscription: jest.fn(),
    withdrawSubscription: jest.fn(),
    instantCancelSubscription: jest.fn(),
    resumeSubscription: jest.fn(),
  };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const servicePlansRepository = { findById: jest.fn() };
  const customerProfilesRepository = { findByUserIds: jest.fn() };
  const batch = { convert: jest.fn(), unconverted: jest.fn() };
  const fx = { functionalCurrency: jest.fn(), batch: jest.fn() };
  const service = new BillingAdminService(
    subscriptionsRepository as never,
    invoicesRepository as never,
    openPositionsRepository as never,
    invoiceCreationService as never,
    subscriptionService as never,
    usersRepository as never,
    servicePlansRepository as never,
    fx as never,
    customerProfilesRepository as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    customerProfilesRepository.findByUserIds.mockResolvedValue([]);
    subscriptionsRepository.countAll.mockResolvedValue(12);
    subscriptionsRepository.countByStatus.mockResolvedValue(5);
    invoicesRepository.findGlobalOpenOverdueSummary.mockResolvedValue({
      count: 2,
      totalBalance: 100,
      currency: 'EUR',
      unconverted: [{ currency: 'USD', amount: 40 }],
    });
    fx.functionalCurrency.mockReturnValue('EUR');
    fx.batch.mockReturnValue(batch);
    batch.convert.mockImplementation(async (amount: number) => amount);
    batch.unconverted.mockReturnValue([]);
    openPositionsRepository.findDistinctUserIdsWithUnbilled.mockResolvedValue(['user-1', 'user-2']);
    invoiceCreationService.getUnbilledTotalsForUser.mockImplementation(async (id: string) => [
      { currency: 'EUR', amount: id === 'user-1' ? 10 : 5 },
    ]);
  });

  it('getGlobalSummary aggregates KPIs', async () => {
    const result = await service.getGlobalSummary();

    expect(result).toEqual({
      subscriptionsCount: 12,
      activeSubscriptionsCount: 5,
      openOverdueCount: 2,
      openOverdueTotal: 100,
      unbilledTotal: 15,
      currency: 'EUR',
      unconverted: [{ currency: 'USD', amount: 40 }],
    });
    expect(invoicesRepository.findGlobalOpenOverdueSummary).toHaveBeenCalledWith('EUR');
  });

  it('getGlobalSummary converts the EUR unbilled total into another target currency', async () => {
    batch.convert.mockResolvedValue(null);
    batch.unconverted.mockReturnValue([{ currency: 'EUR', amount: 15 }]);

    const result = await service.getGlobalSummary('chf');

    expect(invoicesRepository.findGlobalOpenOverdueSummary).toHaveBeenCalledWith('CHF');
    expect(fx.batch).toHaveBeenCalledWith('CHF');
    expect(batch.convert).toHaveBeenCalledWith(10, 'EUR', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(batch.convert).toHaveBeenCalledWith(5, 'EUR', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(result.currency).toBe('CHF');
    expect(result.unbilledTotal).toBe(0);
    expect(result.unconverted).toEqual([
      { currency: 'EUR', amount: 15 },
      { currency: 'USD', amount: 40 },
    ]);
  });

  it('getGlobalSummary converts unbilled amounts per currency', async () => {
    invoiceCreationService.getUnbilledTotalsForUser.mockImplementation(async (id: string) =>
      id === 'user-1'
        ? [
            { currency: 'EUR', amount: 10 },
            { currency: 'USD', amount: 11 },
          ]
        : [],
    );
    batch.convert.mockImplementation(async (amount: number, currency: string) =>
      currency === 'USD' ? amount / 1.1 : amount,
    );

    const result = await service.getGlobalSummary();

    expect(batch.convert).toHaveBeenCalledWith(11, 'USD', expect.any(String));
    expect(result.unbilledTotal).toBe(20);
  });

  it('listUserSubscriptions returns subscriptions for an existing user', async () => {
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1' });
    subscriptionService.listSubscriptions.mockResolvedValue([{ id: 'sub-1' }]);
    subscriptionService.mapManyToResponses.mockResolvedValue([{ id: 'sub-1', meters: [] }]);

    const result = await service.listUserSubscriptions('user-1', 100, 0);

    expect(subscriptionService.listSubscriptions).toHaveBeenCalledWith('user-1', 100, 0);
    expect(subscriptionService.mapManyToResponses).toHaveBeenCalledWith([{ id: 'sub-1' }]);
    expect(result).toEqual([{ id: 'sub-1', meters: [] }]);
  });

  it('listSubscriptionsForAdmin maps subscriptions with user email and plan name', async () => {
    subscriptionsRepository.findAllForAdmin.mockResolvedValue({
      items: [{ id: 'sub-1', userId: 'user-1', planId: 'plan-1' }],
      total: 1,
    });
    subscriptionService.mapManyToResponses.mockResolvedValue([
      { id: 'sub-1', userId: 'user-1', planId: 'plan-1', number: 'SUB-001' },
    ]);
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@test.local' });
    servicePlansRepository.findById.mockResolvedValue({
      id: 'plan-1',
      name: 'Basic Plan',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
    });
    customerProfilesRepository.findByUserIds.mockResolvedValue([{ userId: 'user-1', company: 'ACME GmbH' }]);

    const result = await service.listSubscriptionsForAdmin({ limit: 10, offset: 0, search: 'promo' });

    expect(subscriptionsRepository.findAllForAdmin).toHaveBeenCalledWith({
      limit: 10,
      offset: 0,
      search: 'promo',
      userId: undefined,
    });
    expect(result.items[0]).toMatchObject({
      number: 'SUB-001',
      userEmail: 'user@test.local',
      customerName: 'ACME GmbH',
      planName: 'Basic Plan',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
    });
    expect(result.total).toBe(1);
  });

  it('listSubscriptionsForAdmin omits planName when the plan is missing', async () => {
    subscriptionsRepository.findAllForAdmin.mockResolvedValue({
      items: [{ id: 'sub-1', userId: 'user-1', planId: 'plan-missing' }],
      total: 1,
    });
    subscriptionService.mapManyToResponses.mockResolvedValue([
      { id: 'sub-1', userId: 'user-1', planId: 'plan-missing', number: 'SUB-002' },
    ]);
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@test.local' });
    servicePlansRepository.findById.mockResolvedValue(null);

    const result = await service.listSubscriptionsForAdmin({ limit: 10, offset: 0 });

    expect(result.items[0].planName).toBeUndefined();
    expect(result.items[0].planName).not.toBe('plan-missing');
  });

  it('cancelSubscriptionForAdmin cancels on behalf of the subscription owner', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'user-1' });
    subscriptionService.cancelSubscription.mockResolvedValue({ id: 'sub-1', userId: 'user-1', planId: 'plan-1' });
    subscriptionService.mapManyToResponses.mockResolvedValue([
      { id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: 'pending_cancel' },
    ]);
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@test.local' });
    servicePlansRepository.findById.mockResolvedValue({ id: 'plan-1', name: 'Basic Plan' });

    const result = await service.cancelSubscriptionForAdmin('sub-1');

    expect(subscriptionService.cancelSubscription).toHaveBeenCalledWith('sub-1', 'user-1');
    expect(result.status).toBe('pending_cancel');
    expect(result.userEmail).toBe('user@test.local');
  });

  it('instantCancelSubscriptionForAdmin cancels on behalf of the subscription owner', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({ id: 'sub-1', userId: 'user-1' });
    subscriptionService.instantCancelSubscription.mockResolvedValue({
      subscription: { id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: 'pending_instant_cancel' },
    });
    subscriptionService.mapManyToResponses.mockResolvedValue([
      { id: 'sub-1', userId: 'user-1', planId: 'plan-1', status: 'pending_instant_cancel' },
    ]);
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@test.local' });
    servicePlansRepository.findById.mockResolvedValue({ id: 'plan-1', name: 'Basic Plan' });

    const result = await service.instantCancelSubscriptionForAdmin('sub-1');

    expect(subscriptionService.instantCancelSubscription).toHaveBeenCalledWith('sub-1', 'user-1');
    expect(result.status).toBe('pending_instant_cancel');
    expect(result.userEmail).toBe('user@test.local');
  });
});
