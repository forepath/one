import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import type { NetworkPresetKind, NetworkPresetState } from '../constants/network-presets.constants';
import { NetworkManagerPresetAssignmentEntity } from '../entities/network-manager-preset-assignment.entity';

@Injectable()
export class NetworkManagerPresetAssignmentsRepository {
  constructor(
    @InjectRepository(NetworkManagerPresetAssignmentEntity)
    private readonly repository: Repository<NetworkManagerPresetAssignmentEntity>,
  ) {}

  async findByIdAndItemId(id: string, itemId: string): Promise<NetworkManagerPresetAssignmentEntity | null> {
    return await this.repository.findOne({ where: { id, itemId, tenantId: getRequiredTenantId() } });
  }

  async findByItemId(itemId: string, kind?: NetworkPresetKind): Promise<NetworkManagerPresetAssignmentEntity[]> {
    return await this.repository.find({
      where: { itemId, tenantId: getRequiredTenantId(), ...(kind ? { kind } : {}) },
      order: { createdAt: 'ASC' },
    });
  }

  /** Oldest first: the order of a rollout. */
  async findByPresetIds(presetIds: readonly string[]): Promise<NetworkManagerPresetAssignmentEntity[]> {
    if (presetIds.length === 0) return [];

    return await this.repository.find({
      where: { presetId: In([...presetIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  async create(
    params: Pick<
      NetworkManagerPresetAssignmentEntity,
      'presetId' | 'kind' | 'subscriptionId' | 'itemId' | 'ownerUserId' | 'rolloutHeld'
    >,
  ): Promise<NetworkManagerPresetAssignmentEntity> {
    return await this.repository.save(
      this.repository.create({
        ...params,
        tenantId: getRequiredTenantId(),
        overrides: {},
        issues: [],
        state: 'pending',
        busyRounds: 0,
        busyAt: null,
        appliedVersion: null,
        appliedSpec: null,
        error: null,
        appliedAt: null,
      }),
    );
  }

  /** A new state ends the waiting of a stopped rollout. False when the assignment is gone. */
  async update(
    id: string,
    changes: Partial<
      Pick<
        NetworkManagerPresetAssignmentEntity,
        | 'overrides'
        | 'state'
        | 'busyRounds'
        | 'busyAt'
        | 'appliedVersion'
        | 'appliedSpec'
        | 'issues'
        | 'error'
        | 'appliedAt'
      >
    >,
  ): Promise<boolean> {
    const result = await this.repository.update({ id, tenantId: getRequiredTenantId() }, {
      ...changes,
      ...(changes.state ? { rolloutHeld: false, busyRounds: 0, busyAt: null } : {}),
      ...(changes.error ? { error: changes.error.slice(0, 300) } : {}),
    } as never);

    return (result.affected ?? 0) > 0;
  }

  async setStates(ids: readonly string[], state: NetworkPresetState): Promise<void> {
    if (ids.length === 0) return;

    await this.repository.update(
      { id: In([...ids]), tenantId: getRequiredTenantId() },
      {
        state,
        rolloutHeld: false,
        busyRounds: 0,
        busyAt: null,
        error: null,
      },
    );
  }

  /** Stops the rollout of a preset for one customer: the waiting services stay as they are until it is resumed. */
  async holdPending(presetId: string, ownerUserId: string): Promise<void> {
    await this.repository.update(
      { presetId, ownerUserId, state: 'pending', tenantId: getRequiredTenantId() },
      { rolloutHeld: true },
    );
  }

  /** The database turns the rules of a deleted assignment into own rules of the service. */
  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteByItemId(itemId: string): Promise<void> {
    await this.repository.delete({ itemId, tenantId: getRequiredTenantId() });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
