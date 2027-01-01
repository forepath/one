import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import type { SwarmStackState } from '../constants/container-swarm.constants';
import { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';

@Injectable()
export class ContainerSwarmStacksRepository {
  constructor(
    @InjectRepository(ContainerSwarmStackEntity)
    private readonly repository: Repository<ContainerSwarmStackEntity>,
  ) {}

  async findBySwarmId(swarmId: string): Promise<ContainerSwarmStackEntity[]> {
    return await this.repository.find({
      where: { swarmId, tenantId: getRequiredTenantId() },
      order: { name: 'ASC' },
    });
  }

  async findByIdAndSwarmId(id: string, swarmId: string): Promise<ContainerSwarmStackEntity | null> {
    return await this.repository.findOne({ where: { id, swarmId, tenantId: getRequiredTenantId() } });
  }

  /** Stacks an add-on manages, of several swarms. */
  async findOwned(swarmIds: readonly string[], ownerModule: string): Promise<ContainerSwarmStackEntity[]> {
    return swarmIds.length === 0
      ? []
      : await this.repository.find({
          where: { swarmId: In([...swarmIds]), ownerModule, tenantId: getRequiredTenantId() },
        });
  }

  async countBySwarmIds(swarmIds: readonly string[]): Promise<Map<string, number>> {
    if (swarmIds.length === 0) return new Map();

    const rows = await this.repository
      .createQueryBuilder('stack')
      .select('stack.swarm_id', 'swarmId')
      .addSelect('COUNT(*)', 'count')
      .where('stack.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere({ swarmId: In([...swarmIds]) })
      .groupBy('stack.swarm_id')
      .getRawMany<{ swarmId: string; count: string }>();

    return new Map(rows.map((row) => [row.swarmId, Number(row.count)]));
  }

  async create(
    params: Pick<ContainerSwarmStackEntity, 'swarmId' | 'name' | 'composeYaml' | 'envFile' | 'publishedPorts'> &
      Partial<Pick<ContainerSwarmStackEntity, 'ownerModule' | 'ownerRef'>>,
  ): Promise<ContainerSwarmStackEntity> {
    return await this.repository.save(
      this.repository.create({ ...params, tenantId: getRequiredTenantId(), state: 'pending', revision: 1 }),
    );
  }

  /** New files (or the same ones again): deployed with the next run. */
  async requeue(
    stack: ContainerSwarmStackEntity,
    files?: Pick<ContainerSwarmStackEntity, 'composeYaml' | 'envFile' | 'publishedPorts'>,
  ): Promise<void> {
    await this.repository.save(
      Object.assign(stack, files ?? {}, {
        state: 'pending',
        error: null,
        waitingSince: null,
        revision: stack.revision + 1,
      }),
    );
  }

  async markRemoving(stack: ContainerSwarmStackEntity): Promise<void> {
    await this.repository.save(
      Object.assign(stack, { state: 'removing', error: null, waitingSince: null, revision: stack.revision + 1 }),
    );
  }

  /** Every stack of a swarm that starts anew. */
  async requeueAll(swarmId: string): Promise<void> {
    await this.repository.update(
      { swarmId, tenantId: getRequiredTenantId(), state: Not('removing') } as never,
      {
        state: 'pending',
        error: null,
        waitingSince: null,
        stoppedServices: [],
        lastDeployedAt: null,
        // The former swarm is gone with everything in it.
        claimed: false,
      } as never,
    );
  }

  /** Result of a deploy, or what it waits for; ignored when the stack was saved again (or removed) meanwhile. */
  async setState(
    stack: Pick<ContainerSwarmStackEntity, 'id' | 'revision'>,
    state: SwarmStackState,
    extra: { error?: string | null; lastDeployedAt?: Date; waitingSince?: Date | null } = {},
  ): Promise<void> {
    await this.repository.update(
      { id: stack.id, revision: stack.revision, tenantId: getRequiredTenantId() },
      { state, waitingSince: null, ...extra, ...(extra.error ? { error: extra.error.slice(0, 2000) } : {}) },
    );
  }

  /** From now on the stack of this name in the swarm is this one. */
  async claim(stack: ContainerSwarmStackEntity): Promise<void> {
    await this.repository.update({ id: stack.id, tenantId: getRequiredTenantId() }, { claimed: true });
    stack.claimed = true;
  }

  /** Services Swarm no longer starts; not a new version of the stack. */
  async setStopped(id: string, stoppedServices: string[]): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { stoppedServices });
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
