import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';

export type SwarmNodePatch = Partial<
  Omit<
    ContainerSwarmNodeEntity,
    'id' | 'tenantId' | 'swarmId' | 'swarm' | 'item' | 'itemId' | 'subscriptionId' | 'createdAt' | 'updatedAt'
  >
>;

@Injectable()
export class ContainerSwarmNodesRepository {
  constructor(
    @InjectRepository(ContainerSwarmNodeEntity)
    private readonly repository: Repository<ContainerSwarmNodeEntity>,
  ) {}

  /** Oldest first (the first manager creates the swarm). */
  async findBySwarmIds(swarmIds: readonly string[]): Promise<ContainerSwarmNodeEntity[]> {
    if (swarmIds.length === 0) return [];

    return await this.repository.find({
      where: { swarmId: In([...swarmIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  async findByIdAndSwarmId(id: string, swarmId: string): Promise<ContainerSwarmNodeEntity | null> {
    return await this.repository.findOne({ where: { id, swarmId, tenantId: getRequiredTenantId() } });
  }

  async findByItemIds(itemIds: readonly string[]): Promise<ContainerSwarmNodeEntity[]> {
    if (itemIds.length === 0) return [];

    return await this.repository.find({ where: { itemId: In([...itemIds]), tenantId: getRequiredTenantId() } });
  }

  async findBySubscriptionId(subscriptionId: string): Promise<ContainerSwarmNodeEntity[]> {
    return await this.repository.find({ where: { subscriptionId, tenantId: getRequiredTenantId() } });
  }

  async create(
    params: Pick<ContainerSwarmNodeEntity, 'swarmId' | 'subscriptionId' | 'itemId' | 'role'>,
  ): Promise<ContainerSwarmNodeEntity> {
    return await this.repository.save(
      this.repository.create({
        ...params,
        tenantId: getRequiredTenantId(),
        availability: 'active',
        state: 'planned',
      }),
    );
  }

  /** Changes single columns. A leaving node keeps leaving: only its removal ends that. */
  async patch(id: string, patch: SwarmNodePatch): Promise<void> {
    await this.repository.update(
      {
        id,
        tenantId: getRequiredTenantId(),
        ...(patch.state && patch.state !== 'leaving' ? { state: Not('leaving') } : {}),
      } as never,
      { ...patch, ...(patch.error ? { error: patch.error.slice(0, 300) } : {}) } as never,
    );
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
