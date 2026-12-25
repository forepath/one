import { NotFoundException } from '@nestjs/common';

import { PromotionRedemptionStatus } from '../constants/promotion.constants';

import { MetersRepository } from './meters.repository';
import { PromotionRedemptionsRepository } from './promotion-redemptions.repository';
import { PromotionsRepository } from './promotions.repository';

const chain = () => {
  const qb: Record<string, jest.Mock> = {};

  for (const method of [
    'where',
    'andWhere',
    'orderBy',
    'take',
    'skip',
    'innerJoin',
    'innerJoinAndSelect',
    'leftJoinAndSelect',
    'setLock',
    'update',
    'set',
  ]) {
    qb[method] = jest.fn(() => qb);
  }

  qb.getOne = jest.fn(async () => null);
  qb.getMany = jest.fn(async () => []);
  qb.getCount = jest.fn(async () => 3);
  qb.getManyAndCount = jest.fn(async () => [[], 0]);
  qb.execute = jest.fn(async () => ({ affected: 2 }));

  return qb;
};
const table = () => {
  const qb = chain();

  return {
    qb,
    createQueryBuilder: jest.fn(() => qb),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(async () => 1),
    find: jest.fn(async () => []),
    findOne: jest.fn(async (): Promise<unknown> => null),
    findOneOrFail: jest.fn(async () => ({ id: 'r-1' })),
  };
};
const tenant = { tenantId: 'default' };

describe('PromotionsRepository', () => {
  const rows = table();
  const repository = new PromotionsRepository(rows as never);

  beforeEach(() => jest.clearAllMocks());

  it('finds codes however they are typed, only of the own tenant', async () => {
    await repository.findByCode(' save10 ');
    expect(rows.qb.where).toHaveBeenCalledWith('promotion.code = :code', { code: 'SAVE10' });
    expect(rows.qb.andWhere).toHaveBeenCalledWith('promotion.tenant_id = :tenantId', tenant);
    await repository.findByIdForUpdate('p-1');
    expect(rows.qb.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(rows.qb.andWhere).toHaveBeenCalledTimes(2);
    await expect(repository.findByIdOrThrow('p-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(repository.update('p-1', { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    expect(rows.update).not.toHaveBeenCalled();
  });

  it('stores codes in upper case for the own tenant', async () => {
    await expect(repository.create({ code: ' save10 ', tenantId: 'other' } as never)).resolves.toEqual({
      code: 'SAVE10',
      ...tenant,
    });
    rows.qb.getOne.mockResolvedValue({ id: 'p-1' });
    await repository.update('p-1', { code: ' new ' });
    expect(rows.update).toHaveBeenCalledWith('p-1', { code: 'NEW' });
  });

  it('lists and counts with the tenant and the search', async () => {
    await expect(repository.countActive()).resolves.toBe(3);
    await expect(repository.findAll(5, 10, 'save')).resolves.toEqual({ items: [], total: 0 });
    expect(rows.qb.take).toHaveBeenCalledWith(5);
    expect(rows.qb.skip).toHaveBeenCalledWith(10);
    expect(rows.qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('ILIKE'), expect.anything());
  });
});

describe('PromotionRedemptionsRepository', () => {
  const rows = table();
  const repository = new PromotionRedemptionsRepository(rows as never);
  const active = PromotionRedemptionStatus.ACTIVE;

  beforeEach(() => jest.clearAllMocks());

  it('applies only active redemptions, oldest first', async () => {
    await repository.findActiveBySubscription('sub-1');
    await repository.findActiveByArticleOrder('order-1');
    expect(rows.find).toHaveBeenNthCalledWith(1, {
      where: { subscriptionId: 'sub-1', status: active },
      relations: { promotion: true, subscription: true },
      order: { redeemedAt: 'ASC' },
    });
    expect(rows.find).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { articleOrderId: 'order-1', status: active } }),
    );
  });

  it('counts every redemption for the limits, active ones per subscription', async () => {
    await repository.countByPromotion('p-1');
    await repository.countByPromotionAndUser('p-1', 'user-1');
    await expect(repository.hasActiveRedemptionForSubscription('p-1', 'sub-1')).resolves.toBe(true);
    expect(rows.count.mock.calls).toEqual([
      [{ where: { promotionId: 'p-1' } }],
      [{ where: { promotionId: 'p-1', userId: 'user-1' } }],
      [{ where: { promotionId: 'p-1', subscriptionId: 'sub-1', status: active } }],
    ]);
  });

  it('writes inside the transaction of the caller', async () => {
    const inside = table();
    const manager = { getRepository: () => inside } as never;

    await repository.create({ userId: 'user-1' }, manager);
    await expect(repository.cancelForArticleOrder('order-1', manager)).resolves.toBe(2);
    expect(inside.save).toHaveBeenCalledWith({ userId: 'user-1' });
    expect(inside.qb.set).toHaveBeenCalledWith({ status: PromotionRedemptionStatus.CANCELLED });
    expect(rows.save).not.toHaveBeenCalled();
    await expect(repository.findByIdOrThrow('r-1')).rejects.toThrow('not found');
    await expect(repository.update('r-1', { status: active })).resolves.toEqual({ id: 'r-1' });
  });

  it('lists the redemptions of one customer', async () => {
    await repository.findByUser('user-1', 5, 10, ' SAVE ');
    await repository.findActiveByUser('user-1');
    expect(rows.qb.where).toHaveBeenCalledWith('redemption.user_id = :userId', { userId: 'user-1' });
    expect(rows.qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('LIKE :term'), { term: '%save%' });
    expect(rows.qb.andWhere).toHaveBeenCalledWith('redemption.status = :status', { status: active });
    await repository.findByPromotion('p-1');
    expect(rows.qb.andWhere).toHaveBeenCalledWith('promotion.tenant_id = :tenantId', tenant);
  });
});

describe('MetersRepository', () => {
  const rows = table();
  const repository = new MetersRepository(rows as never);

  beforeEach(() => jest.clearAllMocks());

  it('reads and writes only meters of the own tenant', async () => {
    await expect(repository.findByIdOrThrow('m-1')).rejects.toBeInstanceOf(NotFoundException);
    await repository.findByKey('traffic');
    expect(rows.findOne).toHaveBeenLastCalledWith({ where: { key: 'traffic', ...tenant } });
    await expect(repository.findByIds([])).resolves.toEqual([]);
    expect(rows.find).not.toHaveBeenCalled();
    await expect(repository.create({ key: 'traffic', tenantId: 'other' })).resolves.toEqual({
      key: 'traffic',
      ...tenant,
    });
    rows.findOne.mockResolvedValue({ id: 'm-1', name: 'old', ...tenant });
    await expect(repository.update('m-1', { name: 'new', tenantId: 'other' })).resolves.toEqual({
      id: 'm-1',
      name: 'new',
      ...tenant,
    });
    await repository.delete('m-1');
    expect(rows.delete).toHaveBeenCalledWith({ id: 'm-1', ...tenant });
    await repository.findAll(5, 0, 'traffic');
    expect(rows.qb.where).toHaveBeenCalledWith('meter.tenant_id = :tenantId', tenant);
  });
});
