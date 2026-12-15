import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { ContainerComposeProjectEntity } from '../entities/container-compose-project.entity';

/** Stored compose projects of the current tenant (every query is tenant-filtered). */
@Injectable()
export class ContainerComposeProjectsRepository {
  constructor(
    @InjectRepository(ContainerComposeProjectEntity)
    private readonly repository: Repository<ContainerComposeProjectEntity>,
  ) {}

  async findByItemAndName(subscriptionItemId: string, name: string): Promise<ContainerComposeProjectEntity | null> {
    return await this.repository.findOne({ where: { subscriptionItemId, name, tenantId: getRequiredTenantId() } });
  }

  /** Creates or replaces the stored copy of a project. */
  async upsert(
    data: Pick<
      ContainerComposeProjectEntity,
      'subscriptionItemId' | 'name' | 'directory' | 'managed' | 'composeYaml' | 'envFile' | 'lastDeployedAt'
    >,
  ): Promise<ContainerComposeProjectEntity> {
    const existing = await this.findByItemAndName(data.subscriptionItemId, data.name);

    return await this.repository.save(
      existing
        ? Object.assign(existing, data, { managed: existing.managed || data.managed })
        : this.repository.create({ ...data, tenantId: getRequiredTenantId() }),
    );
  }

  async markDeployed(subscriptionItemId: string, name: string, at: Date): Promise<void> {
    await this.repository.update({ subscriptionItemId, name, tenantId: getRequiredTenantId() }, { lastDeployedAt: at });
  }

  async delete(subscriptionItemId: string, name: string): Promise<void> {
    await this.repository.delete({ subscriptionItemId, name, tenantId: getRequiredTenantId() });
  }
}
