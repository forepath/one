import { runWithTenantId } from '@forepath/shared/backend';
import { NotFoundException } from '@nestjs/common';

import { DnsZoneGrantsRepository } from './dns-zone-grants.repository';

describe('DnsZoneGrantsRepository', () => {
  const orm = {
    create: jest.fn((row: unknown) => row),
    save: jest.fn(async (row: unknown) => row),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
  };
  const repository = new DnsZoneGrantsRepository(orm as never);
  const inTenant = <T>(read: () => Promise<T>): Promise<T> => runWithTenantId('tenant-a', read);

  beforeEach(() => jest.clearAllMocks());

  it('looks up grants of a customer through their subscriptions', async () => {
    await inTenant(() => repository.findByUserId('user-1'));

    expect(orm.find).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', subscription: { userId: 'user-1' } },
      relations: { zone: true, subscription: true },
      order: { createdAt: 'ASC' },
    });
  });

  it('answers 404 for a grant of another service', async () => {
    await expect(inTenant(() => repository.findByIdAndSubscriptionIdOrThrow('grant-1', 'sub-2'))).rejects.toThrow(
      NotFoundException,
    );
  });

  it('asks nothing without zones', async () => {
    await expect(repository.findByZoneIds([])).resolves.toEqual([]);
    expect(orm.find).not.toHaveBeenCalled();
  });

  it('tells whether a service has the whole zone', async () => {
    orm.count.mockResolvedValue(1);

    await expect(inTenant(() => repository.existsByZoneAndSubscription('zone-1', 'sub-1'))).resolves.toBe(true);
    expect(orm.count).toHaveBeenCalledWith({
      where: { zoneId: 'zone-1', subscriptionId: 'sub-1', scope: 'zone', tenantId: 'tenant-a' },
    });
  });

  it('writes and removes only within the tenant', async () => {
    await inTenant(() => repository.create({ zoneId: 'zone-1' }));
    await inTenant(() => repository.delete('grant-1'));

    expect(orm.save).toHaveBeenCalledWith({ zoneId: 'zone-1', tenantId: 'tenant-a' });
    expect(orm.delete).toHaveBeenCalledWith({ id: 'grant-1', tenantId: 'tenant-a' });
    await expect(inTenant(() => repository.save({ id: 'grant-2', tenantId: 'tenant-b' } as never))).rejects.toThrow(
      NotFoundException,
    );
  });
});
