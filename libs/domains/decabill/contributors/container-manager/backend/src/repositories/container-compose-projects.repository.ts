import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';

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

  /** Projects of a service that another add-on manages (all owners, or one). */
  async listOwnedByItem(subscriptionItemId: string, ownerModule?: string): Promise<ContainerComposeProjectEntity[]> {
    return await this.repository.find({
      where: {
        subscriptionItemId,
        tenantId: getRequiredTenantId(),
        ownerModule: ownerModule ?? Not(IsNull()),
      },
      order: { name: 'ASC' },
    });
  }

  /**
   * Creates or replaces the stored copy of a project. Owner and origin are kept when the caller leaves them out (a
   * Container Manager save never clears another add-on's ownership; owned projects are refused before this anyway).
   */
  async upsert(
    data: Pick<
      ContainerComposeProjectEntity,
      'subscriptionItemId' | 'name' | 'directory' | 'managed' | 'composeYaml' | 'envFile' | 'lastDeployedAt'
    > &
      Partial<Pick<ContainerComposeProjectEntity, 'ownerModule' | 'ownerRef' | 'origin'>>,
  ): Promise<ContainerComposeProjectEntity> {
    const existing = await this.findByItemAndName(data.subscriptionItemId, data.name);

    return await this.repository.save(
      existing
        ? Object.assign(existing, data, {
            managed: existing.managed || data.managed,
            ownerModule: data.ownerModule !== undefined ? data.ownerModule : existing.ownerModule,
            ownerRef: data.ownerRef !== undefined ? data.ownerRef : existing.ownerRef,
            origin: data.origin !== undefined ? data.origin : existing.origin,
          })
        : this.repository.create({
            ownerModule: null,
            ownerRef: null,
            origin: null,
            ...data,
            tenantId: getRequiredTenantId(),
          }),
    );
  }

  /** Takes the name for a project nobody has a record of. False: somebody else was faster. */
  async claim(
    data: Pick<
      ContainerComposeProjectEntity,
      | 'subscriptionItemId'
      | 'name'
      | 'directory'
      | 'managed'
      | 'composeYaml'
      | 'envFile'
      | 'ownerModule'
      | 'ownerRef'
      | 'origin'
    >,
  ): Promise<boolean> {
    try {
      await this.repository.insert({ ...data, lastDeployedAt: null, tenantId: getRequiredTenantId() });

      return true;
    } catch (error) {
      if ((error as { driverError?: { code?: string } }).driverError?.code === '23505') return false;

      throw error;
    }
  }

  /** Removes every stored project of one owner on a service (subscription teardown: database only). */
  async deleteOwned(subscriptionItemId: string, ownerModule: string): Promise<void> {
    await this.repository.delete({ subscriptionItemId, ownerModule, tenantId: getRequiredTenantId() });
  }

  async markDeployed(subscriptionItemId: string, name: string, at: Date): Promise<void> {
    await this.repository.update({ subscriptionItemId, name, tenantId: getRequiredTenantId() }, { lastDeployedAt: at });
  }

  async delete(subscriptionItemId: string, name: string): Promise<void> {
    await this.repository.delete({ subscriptionItemId, name, tenantId: getRequiredTenantId() });
  }
}
