import { SubscriptionStatus } from '../../entities/subscription.entity';

import { SubscriptionsOfProfilesService } from './subscriptions-of-profiles.service';
import { inTenant, pointsOf, rowsByTable, subjectOf } from './testing/records.testing';

describe('SubscriptionsOfProfilesService', () => {
  const query = jest.fn();
  const subscriptions = { findAllByUser: jest.fn(), findAllForUserInTenant: jest.fn() };
  const service = new SubscriptionsOfProfilesService({ query } as never, subscriptions as never);

  beforeEach(() => jest.resetAllMocks());

  it('counts active and all subscriptions of the own tenant', async () => {
    query.mockImplementation(rowsByTable({ billing_subscriptions: [{ active: '2', total: '3' }] }));

    await expect(inTenant(() => service.countForCustomer({ userId: 'u1' }))).resolves.toEqual({
      activeSubscriptions: 2,
      totalSubscriptions: 3,
    });
    expect(query).toHaveBeenCalledWith(expect.any(String), ['u1', 'acme']);
  });

  it('keeps the currency while a subscription runs, asked in the transaction of the caller', async () => {
    const manager = { query: jest.fn().mockResolvedValue([{ count: '2' }]) };

    await expect(service.listCurrencyBlockers('u1', manager as never)).resolves.toEqual([
      { reason: 'subscriptions', count: 2 },
    ]);
    expect(manager.query).toHaveBeenCalledWith(expect.stringContaining("status <> 'canceled'"), ['u1']);
    expect(query).not.toHaveBeenCalled();
  });

  it('keeps customers with a subscription', async () => {
    subscriptions.findAllByUser.mockResolvedValueOnce([{ id: 's1' }]).mockResolvedValueOnce([]);

    await expect(service.findDeletionBlocker(subjectOf('customer'))).resolves.toBe(
      'Cannot delete profile for user with subscriptions',
    );
    await expect(service.findDeletionBlocker(subjectOf('customer'))).resolves.toBeNull();
    await expect(service.findDeletionBlocker(subjectOf('employee'))).resolves.toBeNull();
    expect(subscriptions.findAllByUser).toHaveBeenCalledTimes(2);
  });

  it('trusts customers with a history, less after a withdrawal', async () => {
    subscriptions.findAllForUserInTenant
      .mockResolvedValueOnce([{ status: SubscriptionStatus.ACTIVE, withdrawnAt: null }])
      .mockResolvedValueOnce([{ status: SubscriptionStatus.PENDING_WITHDRAWAL, withdrawnAt: new Date() }])
      .mockResolvedValueOnce([]);

    const points = async (): Promise<Record<string, number>> =>
      pointsOf(await service.listTrustFactors(subjectOf('customer')));

    await expect(points()).resolves.toEqual({ active_or_past_subscription: 15, no_withdrawal: 10 });
    await expect(points()).resolves.toEqual({ active_or_past_subscription: 15, product_withdrawal: -25 });
    await expect(points()).resolves.toEqual({});
    await expect(service.listTrustFactors(subjectOf('employee'))).resolves.toEqual([]);
  });

  it('asks for used references', async () => {
    query.mockResolvedValue([{ kind: 'order', value: 'po-1' }]);

    await expect(service.listUsedReferences('u1', [{ kind: 'order', value: 'PO-1' }])).resolves.toEqual([
      { kind: 'order', value: 'po-1' },
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('billing_subscriptions'), ['u1', ['po-1']]);
  });
});
