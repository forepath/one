import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Raw, Repository } from 'typeorm';

import { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import { ContainerSwarmVolumeCopyEntity } from '../entities/container-swarm-volume-copy.entity';
import { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import { ContainerSwarmEntity } from '../entities/container-swarm.entity';

import { ContainerSwarmStacksRepository } from './container-swarm-stacks.repository';

export type SwarmVolumePatch = Partial<
  Omit<ContainerSwarmVolumeEntity, 'id' | 'tenantId' | 'swarmId' | 'swarm' | 'createdAt' | 'updatedAt'>
>;
export type SwarmVolumeCopyPatch = Partial<
  Pick<ContainerSwarmVolumeCopyEntity, 'state' | 'count' | 'used' | 'held' | 'restoredAt' | 'backupAt' | 'seenAt'>
>;
export type SwarmVolumeInput = Pick<
  ContainerSwarmVolumeEntity,
  'swarmId' | 'stackName' | 'key' | 'kind' | 'path' | 'earlierName' | 'perServer' | 'users' | 'itemId' | 'serverName'
> &
  Partial<Pick<ContainerSwarmVolumeEntity, 'decision' | 'state' | 'reason' | 'candidates' | 'fromImage'>>;

/** Volumes and stacks that change together or not at all. */
export interface SwarmStorageTransaction {
  volumes: Pick<ContainerSwarmVolumesRepository, 'create' | 'patch' | 'patchKept' | 'delete' | 'findBySwarmId'>;
  stacks: ContainerSwarmStacksRepository;
}

/** Volumes of swarms and their directories on the servers. */
@Injectable()
export class ContainerSwarmVolumesRepository {
  constructor(
    @InjectRepository(ContainerSwarmVolumeEntity)
    private readonly volumes: Repository<ContainerSwarmVolumeEntity>,
    @InjectRepository(ContainerSwarmVolumeCopyEntity)
    private readonly copies: Repository<ContainerSwarmVolumeCopyEntity>,
  ) {}

  /**
   * A volume that has a new name while its stack still has the old file would be replaced by an empty one. Only one at a
   * time per swarm: what `work` reads stays true until it is done.
   */
  async transaction<T>(swarmId: string, work: (repositories: SwarmStorageTransaction) => Promise<T>): Promise<T> {
    return await this.volumes.manager.transaction(async (manager) => {
      await manager.getRepository(ContainerSwarmEntity).findOne({
        select: { id: true },
        where: { id: swarmId, tenantId: getRequiredTenantId() },
        lock: { mode: 'pessimistic_write' },
      });

      return await work({
        volumes: new ContainerSwarmVolumesRepository(
          manager.getRepository(ContainerSwarmVolumeEntity),
          manager.getRepository(ContainerSwarmVolumeCopyEntity),
        ),
        stacks: new ContainerSwarmStacksRepository(manager.getRepository(ContainerSwarmStackEntity)),
      });
    });
  }

  async findBySwarmId(swarmId: string): Promise<ContainerSwarmVolumeEntity[]> {
    return await this.volumes.find({
      where: { swarmId, tenantId: getRequiredTenantId() },
      order: { stackName: 'ASC', key: 'ASC' },
    });
  }

  async findByIdAndSwarmId(id: string, swarmId: string): Promise<ContainerSwarmVolumeEntity | null> {
    return await this.volumes.findOne({ where: { id, swarmId, tenantId: getRequiredTenantId() } });
  }

  async create(params: SwarmVolumeInput): Promise<ContainerSwarmVolumeEntity> {
    return await this.volumes.save(
      this.volumes.create({ state: 'planned', candidates: [], ...params, tenantId: getRequiredTenantId() }),
    );
  }

  async patch(id: string, patch: SwarmVolumePatch): Promise<void> {
    await this.volumes.update({ id, tenantId: getRequiredTenantId() }, patch as never);
  }

  /** False: its data is being deleted, so nothing was changed. */
  async patchKept(id: string, patch: SwarmVolumePatch): Promise<boolean> {
    const { affected } = await this.volumes.update(
      {
        id,
        tenantId: getRequiredTenantId(),
        decision: Raw((column) => `(${column} IS NULL OR ${column}->>'action' <> 'delete')`),
      },
      patch as never,
    );

    return !!affected;
  }

  /** Only while the customer has not decided. `seen`: and only if the question is still this one. False: not changed. */
  async patchUndecided(
    id: string,
    patch: SwarmVolumePatch,
    seen?: Pick<ContainerSwarmVolumeEntity, 'state' | 'reason' | 'candidates'>,
  ): Promise<boolean> {
    const { affected } = await this.volumes.update(
      {
        id,
        tenantId: getRequiredTenantId(),
        decision: IsNull(),
        ...(seen
          ? {
              state: seen.state,
              reason: seen.reason ?? IsNull(),
              candidates: Raw((column) => `${column} = CAST(:seen AS jsonb)`, {
                seen: JSON.stringify(seen.candidates),
              }),
            }
          : {}),
      },
      patch as never,
    );

    return !!affected;
  }

  /**
   * From here on no stack can take the volume. `unused`: only if no stack uses it; one that never started can then go
   * whatever was decided about it. False: something else happens with it, or a stack uses it.
   */
  async claimDeletion(id: string, unused: boolean): Promise<boolean> {
    const { affected } = await this.volumes.update(
      {
        id,
        tenantId: getRequiredTenantId(),
        decision: Raw((column) =>
          unused
            ? `(${column} IS NULL OR ${column}->>'action' = 'delete' OR placed_at IS NULL)`
            : `(${column} IS NULL OR ${column}->>'action' = 'delete')`,
        ),
        ...(unused ? { users: Raw((column) => `${column} = '[]'::jsonb`) } : {}),
      },
      { decision: { action: 'delete' } },
    );

    return !!affected;
  }

  async delete(id: string): Promise<void> {
    await this.volumes.delete({ id, tenantId: getRequiredTenantId() });
  }

  // ---- directories ----

  async findCopies(volumeIds: readonly string[]): Promise<ContainerSwarmVolumeCopyEntity[]> {
    if (volumeIds.length === 0) return [];

    return await this.copies.find({
      where: { volumeId: In([...volumeIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async createCopy(
    params: Pick<ContainerSwarmVolumeCopyEntity, 'volumeId' | 'itemId'> & SwarmVolumeCopyPatch,
  ): Promise<ContainerSwarmVolumeCopyEntity> {
    return await this.copies.save(
      this.copies.create({
        state: 'creating',
        count: 0,
        used: false,
        held: false,
        ...params,
        tenantId: getRequiredTenantId(),
      }),
    );
  }

  async deleteCopy(id: string): Promise<void> {
    await this.copies.delete({ id, tenantId: getRequiredTenantId() });
  }

  async patchCopy(id: string, patch: SwarmVolumeCopyPatch): Promise<void> {
    await this.copies.update({ id, tenantId: getRequiredTenantId() }, patch);
  }
}
