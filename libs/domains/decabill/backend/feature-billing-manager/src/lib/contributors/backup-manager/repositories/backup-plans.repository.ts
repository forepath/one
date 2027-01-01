import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';

import { BackupPlanEntity } from '../entities/backup-plan.entity';

/** Backup plans of the current tenant. */
@Injectable()
export class BackupPlansRepository {
  constructor(
    @InjectRepository(BackupPlanEntity)
    private readonly repository: Repository<BackupPlanEntity>,
  ) {}

  async findByItem(subscriptionItemId: string): Promise<BackupPlanEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByUser(userId: string): Promise<BackupPlanEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findEnabled(): Promise<BackupPlanEntity[]> {
    return await this.repository.find({ where: { enabled: true, tenantId: getRequiredTenantId() } });
  }

  async findDue(now: Date): Promise<BackupPlanEntity[]> {
    return await this.repository.find({
      where: { enabled: true, nextRunAt: LessThanOrEqual(now), tenantId: getRequiredTenantId() },
      order: { nextRunAt: 'ASC' },
      take: 500,
    });
  }

  async findById(id: string): Promise<BackupPlanEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<BackupPlanEntity>): Promise<BackupPlanEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(plan: BackupPlanEntity): Promise<BackupPlanEntity> {
    return await this.repository.save(plan);
  }

  async update(id: string, data: Partial<BackupPlanEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /** Moves the next start on; false when another process already did (each start is queued once). */
  async advance(plan: BackupPlanEntity, nextRunAt: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ nextRunAt })
      .where('id = :id AND tenant_id = :tenantId AND enabled = true AND next_run_at <= :due', {
        id: plan.id,
        tenantId: getRequiredTenantId(),
        due: plan.nextRunAt,
      })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async disableByItem(subscriptionItemId: string): Promise<void> {
    await this.repository.update(
      { subscriptionItemId, tenantId: getRequiredTenantId() },
      { enabled: false, nextRunAt: null },
    );
  }
}
