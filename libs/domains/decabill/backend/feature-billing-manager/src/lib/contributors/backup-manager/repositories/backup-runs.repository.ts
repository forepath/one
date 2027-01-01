import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, LessThan, type FindOptionsWhere, Repository } from 'typeorm';

import {
  BACKUP_OPEN_STATUSES,
  BACKUP_USABLE_STATUSES,
  type BackupRunStatus,
} from '../constants/backup-manager.constants';
import { BackupRunEntity } from '../entities/backup-run.entity';

export interface BackupRunFilter {
  userId?: string;
  subscriptionItemId?: string;
  planId?: string;
  status?: BackupRunStatus;
}

/** Backups of the current tenant. */
@Injectable()
export class BackupRunsRepository {
  constructor(
    @InjectRepository(BackupRunEntity)
    private readonly repository: Repository<BackupRunEntity>,
  ) {}

  async list(
    filter: BackupRunFilter,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<{ items: BackupRunEntity[]; total: number }> {
    const where = { ...filter, tenantId: getRequiredTenantId() };
    const like = search ? ILike(`%${search.replace(/[\\%_]/g, '\\$&')}%`) : null;
    const [items, total] = await this.repository.findAndCount({
      where: like
        ? [
            { ...where, serviceName: like },
            { ...where, planName: like },
          ]
        : where,
      order: { queuedAt: 'DESC' },
      take: limit,
      skip: offset,
    });

    return { items, total };
  }

  async findById(id: string): Promise<BackupRunEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByStatus(status: BackupRunStatus, limit = 500): Promise<BackupRunEntity[]> {
    return await this.repository.find({
      where: { status, tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
      take: limit,
    });
  }

  async findOpenByPlan(planId: string): Promise<BackupRunEntity | null> {
    return await this.repository.findOne({
      where: { planId, status: In([...BACKUP_OPEN_STATUSES]), tenantId: getRequiredTenantId() },
    });
  }

  async countOpen(where: Pick<BackupRunFilter, 'subscriptionItemId'> & { setIds?: string[] }): Promise<number> {
    const { setIds, ...rest } = where;
    const filter: FindOptionsWhere<BackupRunEntity> = {
      ...rest,
      ...(setIds ? { setId: In(setIds) } : {}),
      status: In([...BACKUP_OPEN_STATUSES]),
      tenantId: getRequiredTenantId(),
    };

    return await this.repository.count({ where: filter });
  }

  async findUsableBySets(setIds: readonly string[]): Promise<BackupRunEntity[]> {
    return setIds.length === 0
      ? []
      : await this.repository.find({
          where: {
            setId: In([...setIds]),
            status: In([...BACKUP_USABLE_STATUSES]),
            deleting: false,
            tenantId: getRequiredTenantId(),
          },
          order: { finishedAt: 'DESC' },
        });
  }

  async findDeletingBySet(setId: string): Promise<BackupRunEntity[]> {
    return await this.repository.find({ where: { setId, deleting: true, tenantId: getRequiredTenantId() } });
  }

  /** Newest backup per plan (`usable`: only backups that can be restored). */
  async findLatestByPlans(planIds: readonly string[], usable: boolean): Promise<Map<string, BackupRunEntity>> {
    if (planIds.length === 0) return new Map();

    const query = this.repository
      .createQueryBuilder('r')
      .distinctOn(['r.plan_id'])
      .where('r.tenant_id = :tenantId AND r.plan_id IN (:...planIds) AND r.deleting = false', {
        tenantId: getRequiredTenantId(),
        planIds: [...planIds],
      })
      .andWhere(usable ? `r.status IN ('succeeded', 'warning')` : `r.status NOT IN ('queued', 'running', 'canceled')`)
      .orderBy('r.plan_id')
      .addOrderBy('r.finished_at', 'DESC', 'NULLS LAST');

    return new Map((await query.getMany()).map((run) => [run.planId as string, run]));
  }

  async findUsableByItemSince(subscriptionItemId: string, since: Date): Promise<BackupRunEntity[]> {
    return await this.repository
      .createQueryBuilder('r')
      .where('r.tenant_id = :tenantId AND r.subscription_item_id = :subscriptionItemId', {
        tenantId: getRequiredTenantId(),
        subscriptionItemId,
      })
      .andWhere(`r.kind = 'backup' AND r.status IN ('succeeded', 'warning') AND r.finished_at >= :since`, { since })
      .orderBy('r.finished_at', 'ASC')
      .take(2000)
      .getMany();
  }

  async create(data: Partial<BackupRunEntity>): Promise<BackupRunEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<BackupRunEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /** Status change that only one process can win. */
  async transition(id: string, from: BackupRunStatus, data: Partial<BackupRunEntity>): Promise<boolean> {
    const result = await this.repository.update({ id, status: from, tenantId: getRequiredTenantId() }, data as never);

    return (result.affected ?? 0) > 0;
  }

  async markDeleting(ids: readonly string[]): Promise<void> {
    if (ids.length > 0) {
      await this.repository.update(
        { id: In([...ids]), tenantId: getRequiredTenantId() },
        { deleting: true, deletingSince: new Date() },
      );
    }
  }

  async markExpiredSafety(before: Date): Promise<void> {
    await this.repository.update(
      {
        kind: 'safety',
        status: In([...BACKUP_USABLE_STATUSES]),
        deleting: false,
        finishedAt: LessThan(before),
        tenantId: getRequiredTenantId(),
      },
      { deleting: true, deletingSince: new Date() },
    );
  }

  async deleteByIds(ids: readonly string[]): Promise<void> {
    if (ids.length > 0) await this.repository.delete({ id: In([...ids]), tenantId: getRequiredTenantId() });
  }

  /** Keeps the history of unusable backups when their set goes. */
  async detachUnusable(setId: string): Promise<void> {
    await this.repository.update(
      { setId, status: In(['failed', 'canceled']), tenantId: getRequiredTenantId() },
      { setId: null },
    );
  }

  /** Old failed and canceled attempts. */
  async pruneHistory(before: Date): Promise<void> {
    await this.repository.delete({
      status: In(['failed', 'canceled']),
      queuedAt: LessThan(before),
      tenantId: getRequiredTenantId(),
    });
  }
}
