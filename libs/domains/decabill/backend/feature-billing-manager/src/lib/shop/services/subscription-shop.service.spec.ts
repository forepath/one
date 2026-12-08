import { ConflictException } from '@nestjs/common';

import { InventoryWithdrawalRequestKind } from '../../inventory/constants/inventory.constants';

import { SubscriptionShopService } from './subscription-shop.service';

describe('SubscriptionShopService', () => {
  const withdrawalRequests = { raiseForSubscriptionActivation: jest.fn(), cancelPendingFor: jest.fn() };
  const lendingsRepository = { markDueForSubscription: jest.fn() };
  const articleOrders = { countUnconfirmedOrders: jest.fn() };
  const auditLog = { log: jest.fn() };
  const service = new SubscriptionShopService(
    { shortages: jest.fn(), withReservationLock: jest.fn() } as never,
    { resolveForOrder: jest.fn(), defaultSnapshot: jest.fn() } as never,
    withdrawalRequests as never,
    lendingsRepository as never,
    auditLog as never,
    articleOrders as never,
  );
  const plan = { name: 'Fiber', inventoryArticles: [{ articleId: 'a1', quantity: 1 }] };

  beforeEach(() => jest.clearAllMocks());

  it('knows which plans ship goods and their demands', () => {
    expect(service.shipsGoods(plan)).toBe(true);
    expect(service.shipsGoods({ inventoryArticles: [{ articleId: 'a1', quantity: 0 }] })).toBe(false);
    expect(service.shipsGoods({ inventoryArticles: null })).toBe(false);
    expect(service.demandsOf(plan)).toEqual([{ articleId: 'a1', quantity: 1 }]);
  });

  it('raises activation requests only for plans with articles', async () => {
    const subscription = { id: 's1', number: 'SUB-1', userId: 'u1', deliveryAddress: null };

    await service.onActivated(subscription, { name: 'Plain', inventoryArticles: [] });
    expect(withdrawalRequests.raiseForSubscriptionActivation).not.toHaveBeenCalled();

    await service.onActivated(subscription, plan);
    expect(withdrawalRequests.raiseForSubscriptionActivation).toHaveBeenCalledWith(subscription, plan);
  });

  it('releases reservations and makes lendings due when a subscription ends, without throwing', async () => {
    lendingsRepository.markDueForSubscription.mockResolvedValue(['l1']);

    await service.onEnded({ id: 's1', userId: 'u1' });

    // Paid withdrawals still ship: only lending requests are cancelled at a regular end.
    expect(withdrawalRequests.cancelPendingFor).toHaveBeenCalledWith(
      { subscriptionId: 's1' },
      'Subscription ended',
      InventoryWithdrawalRequestKind.LENDING,
    );
    expect(lendingsRepository.markDueForSubscription).toHaveBeenCalledWith(
      's1',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'inventory.lending.return_due' }));

    // Nothing kept or paid (withdrawal, unconfirmed cancel, failed fulfilment): every pending request is released.
    await service.onEnded({ id: 's1', userId: 'u1' }, { releaseAll: true });
    expect(withdrawalRequests.cancelPendingFor).toHaveBeenLastCalledWith(
      { subscriptionId: 's1' },
      'Subscription ended',
      undefined,
    );

    lendingsRepository.markDueForSubscription.mockRejectedValue(new Error('db down'));
    await expect(service.onEnded({ id: 's1', userId: 'u1' })).resolves.toBeUndefined();
  });

  it('caps unconfirmed orders per customer', async () => {
    articleOrders.countUnconfirmedOrders.mockResolvedValueOnce(4).mockResolvedValueOnce(5);

    await expect(service.assertMayAwaitConfirmation('u1')).resolves.toBeUndefined();
    await expect(service.assertMayAwaitConfirmation('u1')).rejects.toBeInstanceOf(ConflictException);
  });
});
