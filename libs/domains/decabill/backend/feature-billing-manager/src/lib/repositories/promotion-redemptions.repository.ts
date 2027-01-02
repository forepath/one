import { applyPromotionTenantFilter, applyUserTenantFilter } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, SelectQueryBuilder } from 'typeorm';

import { PromotionRedemptionStatus } from '../constants/promotion.constants';
import { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';

@Injectable()
export class PromotionRedemptionsRepository {
  constructor(
    @InjectRepository(PromotionRedemptionEntity)
    private readonly repository: Repository<PromotionRedemptionEntity>,
  ) {}

  private resolveRepository(manager?: EntityManager): Repository<PromotionRedemptionEntity> {
    return manager ? manager.getRepository(PromotionRedemptionEntity) : this.repository;
  }

  async findById(id: string): Promise<PromotionRedemptionEntity | null> {
    return await this.repository.findOne({
      where: { id },
      relations: { promotion: true, subscription: true, articleOrder: true },
    });
  }

  async findByIdOrThrow(id: string): Promise<PromotionRedemptionEntity> {
    const entity = await this.findById(id);

    if (!entity) {
      throw new Error(`Promotion redemption ${id} not found`);
    }

    return entity;
  }

  async create(data: Partial<PromotionRedemptionEntity>, manager?: EntityManager): Promise<PromotionRedemptionEntity> {
    const repository = this.resolveRepository(manager);
    const entity = repository.create(data);

    return await repository.save(entity);
  }

  async update(id: string, data: Partial<PromotionRedemptionEntity>): Promise<PromotionRedemptionEntity> {
    await this.repository.update(id, data);

    return await this.repository.findOneOrFail({ where: { id } });
  }

  async countByPromotion(promotionId: string): Promise<number> {
    return await this.repository.count({ where: { promotionId } });
  }

  async countByPromotionAndUser(promotionId: string, userId: string): Promise<number> {
    return await this.repository.count({ where: { promotionId, userId } });
  }

  async hasActiveRedemptionForSubscription(
    promotionId: string,
    subscriptionId: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const repository = this.resolveRepository(manager);
    const count = await repository.count({
      where: {
        promotionId,
        subscriptionId,
        status: PromotionRedemptionStatus.ACTIVE,
      },
    });

    return count > 0;
  }

  async findActiveBySubscription(subscriptionId: string): Promise<PromotionRedemptionEntity[]> {
    return await this.repository.find({
      where: { subscriptionId, status: PromotionRedemptionStatus.ACTIVE },
      relations: { promotion: true, subscription: true },
      order: { redeemedAt: 'ASC' },
    });
  }

  /** Active redemptions of an article order (applied once, on the order's invoice). */
  async findActiveByArticleOrder(articleOrderId: string): Promise<PromotionRedemptionEntity[]> {
    return await this.repository.find({
      where: { articleOrderId, status: PromotionRedemptionStatus.ACTIVE },
      relations: { promotion: true },
      order: { redeemedAt: 'ASC' },
    });
  }

  /** Cancels every not yet cancelled redemption of an article order (declined or cancelled order). */
  async cancelForArticleOrder(articleOrderId: string, manager?: EntityManager): Promise<number> {
    const result = await this.resolveRepository(manager)
      .createQueryBuilder()
      .update(PromotionRedemptionEntity)
      .set({ status: PromotionRedemptionStatus.CANCELLED })
      .where('article_order_id = :articleOrderId', { articleOrderId })
      .andWhere('status != :cancelled', { cancelled: PromotionRedemptionStatus.CANCELLED })
      .execute();

    return result.affected ?? 0;
  }

  async findActiveByUser(
    userId: string,
    limit = 10,
    offset = 0,
    search?: string,
  ): Promise<{ items: PromotionRedemptionEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('redemption')
      .innerJoinAndSelect('redemption.promotion', 'promotion')
      .innerJoin('users', 'user', 'user.id = redemption.user_id')
      .leftJoinAndSelect('redemption.subscription', 'subscription')
      .leftJoinAndSelect('redemption.articleOrder', 'articleOrder')
      .where('redemption.user_id = :userId', { userId })
      .andWhere('redemption.status = :status', { status: PromotionRedemptionStatus.ACTIVE })
      .orderBy('redemption.redeemedAt', 'DESC')
      .take(limit)
      .skip(offset);

    applyUserTenantFilter(qb, 'user');
    this.applyRedemptionSearch(qb, search);

    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }

  async findByUser(
    userId: string,
    limit = 10,
    offset = 0,
    search?: string,
  ): Promise<{ items: PromotionRedemptionEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('redemption')
      .innerJoinAndSelect('redemption.promotion', 'promotion')
      .innerJoin('users', 'user', 'user.id = redemption.user_id')
      .leftJoinAndSelect('redemption.subscription', 'subscription')
      .leftJoinAndSelect('redemption.articleOrder', 'articleOrder')
      .where('redemption.user_id = :userId', { userId })
      .orderBy('redemption.redeemedAt', 'DESC')
      .take(limit)
      .skip(offset);

    applyUserTenantFilter(qb, 'user');
    this.applyRedemptionSearch(qb, search);

    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }

  private applyRedemptionSearch(qb: SelectQueryBuilder<PromotionRedemptionEntity>, search?: string): void {
    const term = search?.trim();

    if (!term) {
      return;
    }

    qb.andWhere(
      `(LOWER(promotion.code) LIKE :term
        OR LOWER(promotion.name) LIKE :term
        OR LOWER(COALESCE(promotion.description, '')) LIKE :term
        OR LOWER(redemption.status::text) LIKE :term
        OR CAST(redemption.id AS text) LIKE :term
        OR CAST(redemption.promotion_id AS text) LIKE :term
        OR CAST(redemption.subscription_id AS text) LIKE :term
        OR CAST(redemption.article_order_id AS text) LIKE :term
        OR LOWER(COALESCE(articleOrder.order_number, '')) LIKE :term)`,
      { term: `%${term.toLowerCase()}%` },
    );
  }

  async findByPromotion(
    promotionId: string,
    limit = 10,
    offset = 0,
  ): Promise<{ items: PromotionRedemptionEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('redemption')
      .innerJoinAndSelect('redemption.promotion', 'promotion')
      .leftJoinAndSelect('redemption.subscription', 'subscription')
      .leftJoinAndSelect('redemption.articleOrder', 'articleOrder')
      .where('redemption.promotion_id = :promotionId', { promotionId })
      .orderBy('redemption.redeemedAt', 'DESC')
      .take(limit)
      .skip(offset);

    applyPromotionTenantFilter(qb, 'promotion');

    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }
}
