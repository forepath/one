import { NoticeTargetsService } from './notice-targets.service';

describe('NoticeTargetsService', () => {
  const subscriptions = { findById: jest.fn() };
  const items = { findByIdAndSubscriptionId: jest.fn(), findByIdWithRelations: jest.fn() };
  const service = new NoticeTargetsService(subscriptions as never, items as never);

  beforeEach(() => jest.resetAllMocks());

  it('finds the service and its owner', async () => {
    items.findByIdWithRelations.mockResolvedValue({
      id: 'item-1',
      subscriptionId: 'sub-1',
      subscription: { userId: 'owner-1' },
    });

    await expect(service.findTarget({ itemId: 'item-1' })).resolves.toEqual({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      ownerUserId: 'owner-1',
    });
  });

  it('never mixes a service with the subscription of somebody else', async () => {
    items.findByIdAndSubscriptionId.mockResolvedValue(null);

    await expect(service.findTarget({ itemId: 'item-1', subscriptionId: 'sub-2' })).resolves.toBeNull();
    expect(items.findByIdAndSubscriptionId).toHaveBeenCalledWith('item-1', 'sub-2');
  });

  it('finds a subscription without a service', async () => {
    subscriptions.findById.mockResolvedValueOnce({ id: 'sub-1', userId: 'owner-1' }).mockResolvedValueOnce(null);

    await expect(service.findTarget({ subscriptionId: 'sub-1' })).resolves.toEqual({
      subscriptionId: 'sub-1',
      ownerUserId: 'owner-1',
    });
    await expect(service.findTarget({ subscriptionId: 'sub-2' })).resolves.toBeNull();
  });
});
