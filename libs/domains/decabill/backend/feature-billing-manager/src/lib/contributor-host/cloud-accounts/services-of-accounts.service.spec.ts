import { ServicePlanEntity } from '../../entities/service-plan.entity';

import { ServicesOfAccountsService } from './services-of-accounts.service';

describe('ServicesOfAccountsService', () => {
  const query = jest.fn();
  const findOne = jest.fn();
  const findPlan = jest.fn();
  const builder: Record<string, jest.Mock> = {};
  const service = new ServicesOfAccountsService({
    query,
    getRepository: (entity: unknown) => ({
      createQueryBuilder: () => builder,
      findOne: entity === ServicePlanEntity ? findPlan : findOne,
    }),
  } as never);

  beforeEach(() => {
    jest.clearAllMocks();

    for (const method of ['innerJoin', 'where', 'andWhere', 'take']) builder[method] = jest.fn(() => builder);
  });

  it('lists the services of the customer in the account', async () => {
    query.mockResolvedValue([
      {
        item_id: 'i-1',
        subscription_id: 's-1',
        status: 'canceled',
        provisioning_status: 'active',
        left_in_customer_cloud_at: '2026-12-23T10:00:00.000Z',
      },
    ]);

    await expect(service.list('acc-1', 'user-1')).resolves.toEqual([
      {
        itemId: 'i-1',
        subscriptionId: 's-1',
        subscriptionNumber: null,
        planName: '',
        displayName: null,
        hostname: null,
        subscriptionStatus: 'canceled',
        provisioningStatus: 'active',
        leftInCustomerCloudAt: '2026-12-23T10:00:00.000Z',
      },
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('sub.user_id = $2'), ['acc-1', 'user-1']);
  });

  it('counts services as live until their subscription has ended', async () => {
    query
      .mockResolvedValueOnce([{ account_id: 'acc-1', count: '2' }])
      .mockResolvedValueOnce([{ service_type_id: 'st-1' }, { service_type_id: null }]);

    await expect(service.countLive(['acc-1', 'acc-2'])).resolves.toEqual(new Map([['acc-1', 2]]));
    await expect(service.listLiveServiceTypeIds('acc-1')).resolves.toEqual(['st-1']);
    expect(query).toHaveBeenNthCalledWith(1, expect.any(String), [['acc-1', 'acc-2'], ['canceled']]);
    expect(query).toHaveBeenNthCalledWith(2, expect.any(String), ['acc-1', ['canceled']]);
  });

  it('names at most 50 live servers', async () => {
    builder['getMany'] = jest.fn().mockResolvedValue([{ providerReference: '42' }]);

    await expect(service.listLiveServerReferences('acc-1')).resolves.toEqual(['42']);
    expect(builder['andWhere']).toHaveBeenCalledWith('item.provider_reference IS NOT NULL');
    expect(builder['take']).toHaveBeenCalledWith(50);
  });

  it('clears the account of its services inside the given transaction', async () => {
    const manager = { query: jest.fn() };

    await service.release('acc-1', manager as never);

    expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('SET customer_cloud_account_id = NULL'), [
      'acc-1',
    ]);
    expect(query).not.toHaveBeenCalled();
  });

  it('names a subscription, also when its plan is gone', async () => {
    findOne.mockResolvedValueOnce({ userId: 'user-1', number: 'SUB-1', planId: 'p-1' }).mockResolvedValueOnce(null);
    findPlan.mockResolvedValue(null);

    await expect(service.findSubscription('s-1')).resolves.toEqual({
      userId: 'user-1',
      number: 'SUB-1',
      planName: '',
    });
    await expect(service.findSubscription('s-2')).resolves.toBeNull();
  });
});
