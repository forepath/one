import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';

/** Installations of the current tenant. */
@Injectable()
export class AppStoreInstallationsRepository {
  constructor(
    @InjectRepository(AppStoreInstallationEntity)
    private readonly repository: Repository<AppStoreInstallationEntity>,
  ) {}

  async findByItem(subscriptionItemId: string): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { role: 'DESC', name: 'ASC' },
    });
  }

  async findByItemAndId(subscriptionItemId: string, id: string): Promise<AppStoreInstallationEntity | null> {
    return await this.repository.findOne({ where: { id, subscriptionItemId, tenantId: getRequiredTenantId() } });
  }

  async findById(id: string): Promise<AppStoreInstallationEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByItemAndName(subscriptionItemId: string, name: string): Promise<AppStoreInstallationEntity | null> {
    return await this.repository.findOne({ where: { subscriptionItemId, name, tenantId: getRequiredTenantId() } });
  }

  async findBySubscription(subscriptionId: string): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({ where: { subscriptionId, tenantId: getRequiredTenantId() } });
  }

  async findByUser(userId: string): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
    });
  }

  async findAll(limit = 500): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findByStatuses(statuses: string[]): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({ where: { status: In(statuses) as never, tenantId: getRequiredTenantId() } });
  }

  async countByItem(subscriptionItemId: string): Promise<number> {
    return await this.repository.count({ where: { subscriptionItemId, tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<AppStoreInstallationEntity>): Promise<AppStoreInstallationEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(entity: AppStoreInstallationEntity): Promise<AppStoreInstallationEntity> {
    return await this.repository.save(entity);
  }

  async updateStatus(
    id: string,
    data: Partial<
      Pick<
        AppStoreInstallationEntity,
        'status' | 'statusMessage' | 'runningCount' | 'containerCount' | 'lastCheckedAt' | 'takedownReason'
      >
    >,
  ): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteByItem(subscriptionItemId: string): Promise<void> {
    await this.repository.delete({ subscriptionItemId, tenantId: getRequiredTenantId() });
  }
}
