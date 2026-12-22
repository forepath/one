import { NotFoundException } from '@nestjs/common';

import { SubscriptionAddonsRepository } from './subscription-addons.repository';

describe('SubscriptionAddonsRepository', () => {
  const typeorm = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    count: jest.fn(),
  };
  const repository = new SubscriptionAddonsRepository(typeorm as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('findByIdOrThrow returns entity or throws', async () => {
    typeorm.findOne.mockResolvedValueOnce({ id: 'sa-1' });
    await expect(repository.findByIdOrThrow('sa-1')).resolves.toEqual({ id: 'sa-1' });
    expect(typeorm.findOne).toHaveBeenCalledWith({ where: { id: 'sa-1' }, relations: { addon: true } });

    typeorm.findOne.mockResolvedValueOnce(null);
    await expect(repository.findByIdOrThrow('missing')).rejects.toThrow(NotFoundException);
  });

  it('findBySubscriptionId and active/billable variants query correctly', async () => {
    typeorm.find.mockResolvedValue([]);

    await repository.findBySubscriptionId('sub-1');
    expect(typeorm.find).toHaveBeenCalledWith({
      where: { subscriptionId: 'sub-1' },
      relations: { addon: true },
      order: { createdAt: 'ASC' },
    });

    await repository.findActiveBySubscriptionId('sub-1');
    expect(typeorm.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ subscriptionId: 'sub-1' }),
        relations: { addon: true },
      }),
    );

    await repository.findBillableBySubscriptionId('sub-1');
    expect(typeorm.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ subscriptionId: 'sub-1' }),
      }),
    );
  });

  it('createMany returns empty for no rows and saves otherwise', async () => {
    await expect(repository.createMany([])).resolves.toEqual([]);
    expect(typeorm.create).not.toHaveBeenCalled();

    typeorm.create.mockReturnValue([{ id: 'sa-1' }]);
    typeorm.save.mockResolvedValue([{ id: 'sa-1' }]);
    await expect(repository.createMany([{ subscriptionId: 'sub-1', addonId: 'a-1' }])).resolves.toEqual([
      { id: 'sa-1' },
    ]);
  });

  it('update assigns fields and save persists entity', async () => {
    typeorm.findOne.mockResolvedValue({ id: 'sa-1', status: 'pending' });
    typeorm.save.mockImplementation(async (entity) => entity);

    const updated = await repository.update('sa-1', { status: 'active' });

    expect(updated.status).toBe('active');

    await expect(repository.save({ id: 'sa-1' } as never)).resolves.toEqual({ id: 'sa-1' });
  });

  it('countByAddonId delegates to typeorm count', async () => {
    typeorm.count.mockResolvedValue(3);
    await expect(repository.countByAddonId('a-1')).resolves.toBe(3);
    expect(typeorm.count).toHaveBeenCalledWith({ where: { addonId: 'a-1' } });
  });

  it('findActiveModuleKeysForUser scopes by user, tenant, module add-ons and live statuses', async () => {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([{ moduleKey: 'mesh' }, { moduleKey: null }]),
    };
    const withQb = new SubscriptionAddonsRepository({ createQueryBuilder: jest.fn().mockReturnValue(qb) } as never);

    await expect(withQb.findActiveModuleKeysForUser('u-1', ['mesh', 'other'])).resolves.toEqual(['mesh']);
    expect(qb.where).toHaveBeenCalledWith('subscription.user_id = :userId', { userId: 'u-1' });
    expect(qb.andWhere).toHaveBeenCalledWith('addon.tenant_id = :tenantId', { tenantId: 'default' });
    expect(qb.andWhere).toHaveBeenCalledWith("addon.implementation_type = 'module'");
    expect(qb.andWhere).toHaveBeenCalledWith('addon.module_key IN (:...candidates)', { candidates: ['mesh', 'other'] });
    expect(qb.andWhere).toHaveBeenCalledWith('sa.status IN (:...statuses)', { statuses: ['pending', 'active'] });

    await expect(withQb.findActiveModuleKeysForUser('', ['mesh'])).resolves.toEqual([]);
    await expect(withQb.findActiveModuleKeysForUser('u-1', [])).resolves.toEqual([]);
    expect(qb.getRawMany).toHaveBeenCalledTimes(1);
  });
});
