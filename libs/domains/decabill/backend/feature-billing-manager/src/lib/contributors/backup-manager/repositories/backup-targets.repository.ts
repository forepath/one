import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { BackupTargetEntity } from '../entities/backup-target.entity';

/** Backup targets of the current tenant. */
@Injectable()
export class BackupTargetsRepository {
  constructor(
    @InjectRepository(BackupTargetEntity)
    private readonly repository: Repository<BackupTargetEntity>,
  ) {}

  async findByUser(userId: string): Promise<BackupTargetEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findAll(): Promise<BackupTargetEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { userId: 'ASC', isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<BackupTargetEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: readonly string[]): Promise<BackupTargetEntity[]> {
    return ids.length === 0
      ? []
      : await this.repository.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findDefault(userId: string): Promise<BackupTargetEntity | null> {
    return await this.repository.findOne({ where: { userId, isDefault: true, tenantId: getRequiredTenantId() } });
  }

  async countByUser(userId: string): Promise<number> {
    return await this.repository.count({ where: { userId, tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<BackupTargetEntity>): Promise<BackupTargetEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(target: BackupTargetEntity): Promise<BackupTargetEntity> {
    return await this.repository.save(target);
  }

  async update(id: string, data: Partial<BackupTargetEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /** Makes one target the only default of the customer. */
  async setDefault(userId: string, id: string): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.manager.transaction(async (manager) => {
      await manager.update(BackupTargetEntity, { userId, tenantId, isDefault: true }, { isDefault: false });
      await manager.update(BackupTargetEntity, { id, userId, tenantId }, { isDefault: true });
    });
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
