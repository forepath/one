import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { BackupTargetEntity } from '../entities/backup-target.entity';
import type { BackupSftpServer } from '../types/backup-targets.types';

/** Backup targets of the current tenant. */
@Injectable()
export class BackupTargetsRepository {
  constructor(
    @InjectRepository(BackupTargetEntity)
    private readonly repository: Repository<BackupTargetEntity>,
  ) {}

  async listByUser(userId: string): Promise<BackupTargetEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async listAll(): Promise<BackupTargetEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { userId: 'ASC', isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<BackupTargetEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listByIds(ids: readonly string[]): Promise<BackupTargetEntity[]> {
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

  /**
   * Pins the host keys of the first connection. One conditional update: never replaces pinned keys, and never pins for
   * another server when the address was changed in the meantime.
   */
  async pinHostKeys(id: string, server: BackupSftpServer, hostKeys: readonly string[]): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ config: () => `jsonb_set(config, '{hostKeys}', CAST(:hostKeys AS jsonb))` })
      .where(`id = :id AND tenant_id = :tenantId AND type = 'sftp'`)
      .andWhere(`LOWER(config->>'host') = LOWER(:host) AND COALESCE(config->>'port', '22') = :port`)
      .andWhere(`COALESCE(config->'hostKeys', '[]') IN ('[]', 'null')`)
      .setParameters({
        id,
        tenantId: getRequiredTenantId(),
        host: server.host,
        port: String(server.port),
        hostKeys: JSON.stringify(hostKeys),
      })
      .execute();

    return (result.affected ?? 0) > 0;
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
