import { runWithTenantId } from '@forepath/shared/backend';
import { type DataSource, SelectQueryBuilder } from 'typeorm';

import { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';
import { createSqlDataSource } from '../search/testing/search-sql.testing';

import { PromotionRedemptionsRepository } from './promotion-redemptions.repository';

describe('PromotionRedemptionsRepository', () => {
  const orm = {
    create: jest.fn((row: unknown) => row),
    save: jest.fn(async (row: unknown) => row),
    update: jest.fn(),
    count: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
  };
  const repository = new PromotionRedemptionsRepository(orm as never);

  beforeEach(() => jest.clearAllMocks());

  it('fails for an unknown redemption', async () => {
    orm.findOne.mockResolvedValue(null);

    await expect(repository.findByIdOrThrow('red-9')).rejects.toThrow('red-9');
  });

  it('writes within the transaction of the caller', async () => {
    const inTransaction = { ...orm, save: jest.fn(async (row: unknown) => row) };

    await repository.create({ promotionId: 'promo-1' }, { getRepository: () => inTransaction } as never);

    expect(inTransaction.save).toHaveBeenCalled();
    expect(orm.save).not.toHaveBeenCalled();
  });

  it('counts only active redemptions of a subscription', async () => {
    orm.count.mockResolvedValue(1);

    await expect(repository.hasActiveRedemptionForSubscription('promo-1', 'sub-1')).resolves.toBe(true);
    expect(orm.count).toHaveBeenCalledWith({
      where: { promotionId: 'promo-1', subscriptionId: 'sub-1', status: 'active' },
    });
  });

  it('reads active ones of a subscription with the subscription, oldest first', async () => {
    await repository.findActiveBySubscription('sub-1');

    expect(orm.find).toHaveBeenCalledWith({
      where: { subscriptionId: 'sub-1', status: 'active' },
      relations: { promotion: true, subscription: true },
      order: { redeemedAt: 'ASC' },
    });
  });

  describe('lists', () => {
    let dataSource: DataSource;
    let sql: string;
    let parameters: Record<string, unknown>;

    beforeAll(async () => {
      dataSource = await createSqlDataSource();
      jest.spyOn(SelectQueryBuilder.prototype, 'getManyAndCount').mockImplementation(async function (
        this: SelectQueryBuilder<object>,
      ) {
        sql = this.getQuery();
        parameters = this.getParameters();

        return [[], 0];
      });
    });

    afterAll(() => jest.restoreAllMocks());

    it('show a customer their own of the tenant, with subscription and order', async () => {
      const real = new PromotionRedemptionsRepository(dataSource.getRepository(PromotionRedemptionEntity));

      await runWithTenantId('tenant-a', () => real.findActiveByUser('user-1', 10, 0, 'AO-1'));

      expect(sql).toContain('LEFT JOIN "billing_subscriptions" "subscription"');
      expect(sql).toContain('LEFT JOIN "billing_article_orders" "articleOrder"');
      expect(sql).toContain('"articleOrder"."order_number"');
      expect(parameters).toMatchObject({ userId: 'user-1', status: 'active', tenantId: 'tenant-a', term: '%ao-1%' });
    });

    it('show redemptions of a promotion of the tenant', async () => {
      const real = new PromotionRedemptionsRepository(dataSource.getRepository(PromotionRedemptionEntity));

      await runWithTenantId('tenant-a', () => real.findByPromotion('promo-1'));

      expect(parameters).toMatchObject({ promotionId: 'promo-1', tenantId: 'tenant-a' });
    });
  });
});
