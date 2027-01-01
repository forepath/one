import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import { BackupSetEntity } from '../entities/backup-set.entity';

/** Backup sets of the current tenant. */
@Injectable()
export class BackupSetsRepository {
  constructor(
    @InjectRepository(BackupSetEntity)
    private readonly repository: Repository<BackupSetEntity>,
  ) {}

  async findById(id: string): Promise<BackupSetEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: readonly string[]): Promise<BackupSetEntity[]> {
    return ids.length === 0
      ? []
      : await this.repository.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findIdsByTarget(targetId: string): Promise<string[]> {
    const rows = await this.repository.find({
      select: { id: true },
      where: { targetId, tenantId: getRequiredTenantId() },
    });

    return rows.map((row) => row.id);
  }

  async findByItem(subscriptionItemId: string): Promise<BackupSetEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
    });
  }

  /** The set new incremental backups of a plan go to on a target. */
  async findCurrent(planId: string, targetId: string): Promise<BackupSetEntity | null> {
    return await this.repository.findOne({
      where: { planId, targetId, retired: false, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
    });
  }

  /** Sets with snapshots to remove, and retired sets without a usable backup. */
  async findCleanupCandidates(retryBefore: Date, limit = 200): Promise<BackupSetEntity[]> {
    return await this.repository
      .createQueryBuilder('s')
      .where('s.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('s.cleanup_run_id IS NULL')
      // A set is created right before its first backup is queued.
      .andWhere(`s.created_at < now() - interval '2 minutes'`)
      .andWhere('(s.cleanup_at IS NULL OR s.cleanup_at < :retryBefore)', { retryBefore })
      .andWhere(
        `(EXISTS (SELECT 1 FROM billing_backup_runs r WHERE r.set_id = s.id AND r.deleting)
          OR (s.retired AND NOT EXISTS (SELECT 1 FROM billing_backup_runs r WHERE r.set_id = s.id
            AND NOT r.deleting AND r.status IN ('queued', 'running', 'succeeded', 'warning'))))`,
      )
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM billing_backup_runs r WHERE r.set_id = s.id AND r.status IN ('queued', 'running'))`,
      )
      .orderBy('s.created_at', 'ASC')
      .take(limit)
      .getMany();
  }

  /** Whether a backup, a restore or a removal runs on the server of this service right now. */
  async isItemBusy(itemId: string): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `SELECT 1 FROM billing_backup_runs WHERE subscription_item_id = $1 AND tenant_id = $2 AND status = 'running'
       UNION ALL
       SELECT 1 FROM billing_backup_restores
         WHERE subscription_item_id = $1 AND tenant_id = $2 AND status IN ('running', 'finishing')
       UNION ALL
       SELECT 1 FROM billing_backup_sets WHERE cleanup_item_id = $1 AND tenant_id = $2 AND cleanup_run_id IS NOT NULL
       LIMIT 1`,
      [itemId, getRequiredTenantId()],
    );

    return rows.length > 0;
  }

  async findCleaning(): Promise<BackupSetEntity[]> {
    return await this.repository.find({ where: { cleanupRunId: Not(IsNull()), tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<BackupSetEntity>): Promise<BackupSetEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<BackupSetEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /** Claims the removal for one process. */
  async claimCleanup(id: string, runId: string, itemId: string): Promise<boolean> {
    const result = await this.repository.update(
      { id, cleanupRunId: IsNull(), tenantId: getRequiredTenantId() },
      { cleanupRunId: runId, cleanupItemId: itemId, cleanupAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Older sets of a plan on any target stop taking new backups once a newer one has a usable backup. */
  async retireOthers(planId: string, targetId: string, keepId: string): Promise<void> {
    await this.repository.update(
      { planId, targetId, id: Not(keepId), retired: false, tenantId: getRequiredTenantId() },
      { retired: true },
    );
  }

  async retireByPlan(planId: string): Promise<void> {
    await this.repository.update({ planId, retired: false, tenantId: getRequiredTenantId() }, { retired: true });
  }

  async retireByItem(subscriptionItemId: string): Promise<void> {
    await this.repository.update(
      { subscriptionItemId, retired: false, tenantId: getRequiredTenantId() },
      { retired: true },
    );
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
