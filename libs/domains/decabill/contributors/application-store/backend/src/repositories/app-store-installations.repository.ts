import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreServerInstallation, AppStoreSwarmInstallation } from '../types/app-store-installation.types';

/** Installations of the current tenant. */
@Injectable()
export class AppStoreInstallationsRepository {
  constructor(
    @InjectRepository(AppStoreInstallationEntity)
    private readonly repository: Repository<AppStoreInstallationEntity>,
  ) {}

  async listByItem(subscriptionItemId: string): Promise<AppStoreServerInstallation[]> {
    return (await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { role: 'DESC', name: 'ASC' },
    })) as AppStoreServerInstallation[];
  }

  async findByItemAndId(subscriptionItemId: string, id: string): Promise<AppStoreServerInstallation | null> {
    return (await this.repository.findOne({
      where: { id, subscriptionItemId, tenantId: getRequiredTenantId() },
    })) as AppStoreServerInstallation | null;
  }

  async listBySwarm(swarmId: string): Promise<AppStoreSwarmInstallation[]> {
    return (await this.repository.find({
      where: { swarmId, tenantId: getRequiredTenantId() },
      order: { name: 'ASC' },
    })) as AppStoreSwarmInstallation[];
  }

  async listBySwarms(swarmIds: readonly string[]): Promise<AppStoreSwarmInstallation[]> {
    return swarmIds.length === 0
      ? []
      : ((await this.repository.find({
          where: { swarmId: In([...swarmIds]), tenantId: getRequiredTenantId() },
        })) as AppStoreSwarmInstallation[]);
  }

  async listInSwarms(): Promise<AppStoreSwarmInstallation[]> {
    return (await this.repository.find({
      where: { swarmId: Not(IsNull()), tenantId: getRequiredTenantId() },
    })) as AppStoreSwarmInstallation[];
  }

  async findById(id: string): Promise<AppStoreInstallationEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByItemAndName(subscriptionItemId: string, name: string): Promise<AppStoreServerInstallation | null> {
    return (await this.repository.findOne({
      where: { subscriptionItemId, name, tenantId: getRequiredTenantId() },
    })) as AppStoreServerInstallation | null;
  }

  async listBySubscription(subscriptionId: string): Promise<AppStoreServerInstallation[]> {
    return (await this.repository.find({
      where: { subscriptionId, tenantId: getRequiredTenantId() },
    })) as AppStoreServerInstallation[];
  }

  async listByUser(userId: string): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
    });
  }

  async listAll(limit = 500): Promise<AppStoreInstallationEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  /** On servers only. */
  async listByStatuses(statuses: string[]): Promise<AppStoreServerInstallation[]> {
    return (await this.repository.find({
      where: { status: In(statuses) as never, swarmId: IsNull(), tenantId: getRequiredTenantId() },
    })) as AppStoreServerInstallation[];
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
        | 'status'
        | 'statusMessage'
        | 'statusCode'
        | 'runningCount'
        | 'containerCount'
        | 'lastCheckedAt'
        | 'takedownReason'
        | 'webServer'
        | 'gateways'
        | 'webError'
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
