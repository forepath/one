import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { BackorderEntity, BackorderStatus } from '../entities/backorder.entity';
import { BACKORDERS_SEARCH } from '../search/subscriptions/subscriptions-search.constants';

@Injectable()
export class BackordersRepository {
  constructor(
    @InjectRepository(BackorderEntity)
    private readonly repository: Repository<BackorderEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  async findByIdOrThrow(id: string): Promise<BackorderEntity> {
    const entity = await this.repository
      .createQueryBuilder('backorder')
      .innerJoin('users', 'user', 'user.id = backorder.user_id')
      .where('backorder.id = :id', { id })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Backorder with ID ${id} not found`);
    }

    return entity;
  }

  /** One page of the user's backorders (newest first); `statuses` narrows it (e.g. only pending / retrying). */
  async findAllByUser(
    userId: string,
    limit = 10,
    offset = 0,
    search?: string,
    statuses?: BackorderStatus[],
  ): Promise<BackorderEntity[]> {
    if (search?.trim() && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('backorders', search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
        extraFilters: statuses?.length ? { userId, status: statuses } : { userId },
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        return hydrated.items;
      }
    }

    const qb = this.repository
      .createQueryBuilder('backorder')
      .innerJoin('users', 'user', 'user.id = backorder.user_id')
      .where('backorder.user_id = :userId', { userId })
      .orderBy('backorder.createdAt', 'DESC')
      .take(limit)
      .skip(offset);

    applyUserTenantFilter(qb, 'user');

    if (statuses?.length) {
      qb.andWhere('backorder.status IN (:...statuses)', { statuses });
    }

    if (search?.trim()) {
      filterBySearchText(qb, BACKORDERS_SEARCH, 'backorder', search);
    }

    return await qb.getMany();
  }

  async countFailedByUserId(userId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('backorder')
      .innerJoin('users', 'user', 'user.id = backorder.user_id')
      .where('backorder.user_id = :userId', { userId })
      .andWhere('backorder.status = :status', { status: BackorderStatus.FAILED });

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  /** Pending + retrying + fulfilling — matches customer console “open backorders” KPI. */
  async countOpenByUserId(userId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('backorder')
      .innerJoin('users', 'user', 'user.id = backorder.user_id')
      .where('backorder.user_id = :userId', { userId })
      .andWhere('backorder.status IN (:...statuses)', {
        statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING, BackorderStatus.FULFILLING],
      });

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  async findAllPending(limit = 100, offset = 0): Promise<BackorderEntity[]> {
    const qb = this.repository
      .createQueryBuilder('backorder')
      .innerJoin('users', 'user', 'user.id = backorder.user_id')
      .where('backorder.status IN (:...statuses)', { statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING] })
      .orderBy('backorder.createdAt', 'ASC')
      .take(limit)
      .skip(offset);

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async create(dto: Partial<BackorderEntity>): Promise<BackorderEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<BackorderEntity>): Promise<BackorderEntity> {
    const entity = await this.findByIdOrThrow(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  /**
   * Atomically claims a pending / retrying backorder for fulfilment (`fulfilling`). Only one caller wins: a concurrent
   * customer retry, admin retry or retry job gets `false` and must not provision. Callers resolve the backorder in
   * the current tenant first (`findByIdOrThrow`).
   */
  async claimForFulfilment(id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(BackorderEntity)
      .set({ status: BackorderStatus.FULFILLING })
      .where('id = :id', { id })
      .andWhere('status IN (:...statuses)', { statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING] })
      .returning(['id'])
      .execute();

    return (result.affected ?? (Array.isArray(result.raw) ? result.raw.length : 0)) > 0;
  }

  /** Releases a claim after a failed fulfilment (`fulfilling` → `status`); a no-op when the claim is gone. */
  async releaseFulfilmentClaim(id: string, status: BackorderStatus.PENDING | BackorderStatus.RETRYING): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update(BackorderEntity)
      .set({ status })
      .where('id = :id', { id })
      .andWhere('status = :claimed', { claimed: BackorderStatus.FULFILLING })
      .execute();
  }

  /**
   * Customer retry: marks a pending backorder as `retrying` (queued for the retry job). `false` when the backorder is
   * no longer pending / retrying (claimed, fulfilled, cancelled).
   */
  async markQueuedForRetry(id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(BackorderEntity)
      .set({ status: BackorderStatus.RETRYING })
      .where('id = :id', { id })
      .andWhere('status IN (:...statuses)', { statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING] })
      .returning(['id'])
      .execute();

    return (result.affected ?? (Array.isArray(result.raw) ? result.raw.length : 0)) > 0;
  }

  async cancelPendingForUserPlan(userId: string, planId: string): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update(BackorderEntity)
      .set({ status: BackorderStatus.CANCELLED })
      .where('user_id = :userId', { userId })
      .andWhere('plan_id = :planId', { planId })
      .andWhere('status IN (:...statuses)', { statuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING] })
      .execute();
  }
}
