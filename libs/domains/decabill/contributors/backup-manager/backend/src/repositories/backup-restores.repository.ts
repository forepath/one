import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { BACKUP_OPEN_RESTORE_STATUSES } from '../constants/backup-model.constants';
import { BackupRestoreEntity } from '../entities/backup-restore.entity';
import type { BackupRestoreStatus } from '../types/backup-model.types';

/** Restores of the current tenant. */
@Injectable()
export class BackupRestoresRepository {
  constructor(
    @InjectRepository(BackupRestoreEntity)
    private readonly repository: Repository<BackupRestoreEntity>,
  ) {}

  async list(
    filter: { userId?: string; subscriptionItemId?: string },
    limit: number,
    offset: number,
  ): Promise<{ items: BackupRestoreEntity[]; total: number }> {
    const [items, total] = await this.repository.findAndCount({
      where: { ...filter, tenantId: getRequiredTenantId() },
      order: { queuedAt: 'DESC' },
      take: limit,
      skip: offset,
    });

    return { items, total };
  }

  async findById(id: string): Promise<BackupRestoreEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listOpen(): Promise<BackupRestoreEntity[]> {
    return await this.repository.find({
      where: { status: In([...BACKUP_OPEN_RESTORE_STATUSES]), tenantId: getRequiredTenantId() },
      order: { queuedAt: 'ASC' },
    });
  }

  async countOpen(where: { subscriptionItemId?: string; runId?: string; userId?: string }): Promise<number> {
    return await this.repository.count({
      where: { ...where, status: In([...BACKUP_OPEN_RESTORE_STATUSES]), tenantId: getRequiredTenantId() },
    });
  }

  async create(data: Partial<BackupRestoreEntity>): Promise<BackupRestoreEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<BackupRestoreEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  async transition(id: string, from: BackupRestoreStatus, data: Partial<BackupRestoreEntity>): Promise<boolean> {
    const result = await this.repository.update({ id, status: from, tenantId: getRequiredTenantId() }, data as never);

    return (result.affected ?? 0) > 0;
  }
}
