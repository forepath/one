import { runWithTenantId } from '@forepath/shared/backend';
import { Logger } from '@nestjs/common';

import { SubscriptionSearchService } from './subscription-search.service';

describe('SubscriptionSearchService', () => {
  const index = { isEnabled: jest.fn(), upsert: jest.fn() };
  const subscriptions = { findOne: jest.fn() };
  const users = { findOne: jest.fn() };
  const service = new SubscriptionSearchService(index as never, subscriptions as never, users as never);
  const refresh = async (): Promise<void> => {
    runWithTenantId('tenant-a', () => service.scheduleSubscriptionRefresh('sub-1'));
    await new Promise(setImmediate);
  };

  beforeEach(() => {
    index.isEnabled.mockReturnValue(true);
    index.upsert.mockReset().mockResolvedValue(undefined);
    subscriptions.findOne.mockReset().mockResolvedValue({ id: 'sub-1', userId: 'u-1', plan: { name: 'Starter' } });
    users.findOne.mockReset().mockResolvedValue({ id: 'u-1', email: 'a@example.com' });
  });

  afterEach(() => jest.restoreAllMocks());

  it('writes the subscription with its plan and customer again', async () => {
    await refresh();

    expect(users.findOne).toHaveBeenCalledWith({ where: { id: 'u-1', tenantId: 'tenant-a' } });
    expect(index.upsert).toHaveBeenCalledWith(
      'subscriptions',
      expect.objectContaining({ id: 'sub-1', tenantId: 'tenant-a', planName: 'Starter', userEmail: 'a@example.com' }),
    );
  });

  it('writes nothing for a customer of another tenant, or without an index', async () => {
    users.findOne.mockResolvedValue(null);
    await refresh();
    index.isEnabled.mockReturnValue(false);
    await refresh();

    expect(subscriptions.findOne).toHaveBeenCalledTimes(1);
    expect(index.upsert).not.toHaveBeenCalled();
  });

  it('only logs a failure', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    index.upsert.mockRejectedValue(new Error('down'));
    await refresh();

    expect(warn).toHaveBeenCalledWith('Search refresh failed for subscriptions/sub-1: down');
  });
});
