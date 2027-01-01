import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import type { NetworkPresetKind } from '../constants/network-presets.constants';
import { NetworkManagerPresetEntity, type NetworkPresetRolloutState } from '../entities/network-manager-preset.entity';
import type { NetworkPresetSpec } from '../utils/network-presets.utils';

/** Bookkeeping of the rollout is no change of the preset, and must not show customers that others use it. */
const KEEP_UPDATED_AT = { updatedAt: () => '"updated_at"' };

@Injectable()
export class NetworkManagerPresetsRepository {
  constructor(
    @InjectRepository(NetworkManagerPresetEntity)
    private readonly repository: Repository<NetworkManagerPresetEntity>,
  ) {}

  async findById(id: string): Promise<NetworkManagerPresetEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** Presets a customer can use: own and provided ones (`userId` null: the provided ones only). */
  async findUsable(kind: NetworkPresetKind, userId: string | null): Promise<NetworkManagerPresetEntity[]> {
    const query = this.repository
      .createQueryBuilder('preset')
      .where('preset.tenant_id = :tenantId AND preset.kind = :kind', { tenantId: getRequiredTenantId(), kind });

    query.andWhere(
      userId ? '(preset.user_id = :userId OR preset.user_id IS NULL)' : 'preset.user_id IS NULL',
      userId ? { userId } : {},
    );

    return await query.orderBy('LOWER(preset.name)', 'ASC').addOrderBy('preset.id', 'ASC').take(500).getMany();
  }

  /** Every preset of the tenant (admins). */
  async findAll(kind: NetworkPresetKind): Promise<NetworkManagerPresetEntity[]> {
    return await this.repository
      .createQueryBuilder('preset')
      .where('preset.tenant_id = :tenantId AND preset.kind = :kind', { tenantId: getRequiredTenantId(), kind })
      .orderBy('LOWER(preset.name)', 'ASC')
      .addOrderBy('preset.id', 'ASC')
      .take(1000)
      .getMany();
  }

  async findRunning(): Promise<NetworkManagerPresetEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), rolloutState: 'running' },
      take: 100,
    });
  }

  async countByUser(userId: string | null, kind: NetworkPresetKind): Promise<number> {
    const query = this.repository
      .createQueryBuilder('preset')
      .where('preset.tenant_id = :tenantId AND preset.kind = :kind', { tenantId: getRequiredTenantId(), kind });

    return await query
      .andWhere(userId ? 'preset.user_id = :userId' : 'preset.user_id IS NULL', userId ? { userId } : {})
      .getCount();
  }

  async create(
    params: Pick<NetworkManagerPresetEntity, 'kind' | 'userId' | 'name' | 'description' | 'spec'>,
  ): Promise<NetworkManagerPresetEntity> {
    return await this.repository.save(this.repository.create({ ...params, tenantId: getRequiredTenantId() }));
  }

  /**
   * Saves a change of a preset loaded with `version`; false when someone else changed it meanwhile. New content raises
   * the version.
   */
  async update(
    preset: Pick<NetworkManagerPresetEntity, 'id' | 'version'>,
    changes: { name: string; description: string; spec?: NetworkPresetSpec },
  ): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({
        name: changes.name,
        description: changes.description,
        ...(changes.spec ? { spec: changes.spec as never, version: preset.version + 1 } : {}),
      })
      .where('id = :id AND tenant_id = :tenantId AND version = :version', {
        id: preset.id,
        tenantId: getRequiredTenantId(),
        version: preset.version,
      })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async setRolloutState(id: string, rolloutState: NetworkPresetRolloutState): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { rolloutState, ...KEEP_UPDATED_AT });
  }

  /** Takes the running rollout for `leaseMs`; null when it is not running or another replica has it. */
  async claimRollout(id: string, leaseMs: number): Promise<Date | null> {
    const until = new Date(Date.now() + leaseMs);
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ rolloutLeaseUntil: until, ...KEEP_UPDATED_AT })
      .where(
        `id = :id AND tenant_id = :tenantId AND rollout_state = 'running' AND (rollout_lease_until IS NULL OR rollout_lease_until < :now)`,
        { id, tenantId: getRequiredTenantId(), now: new Date() },
      )
      .execute();

    return (result.affected ?? 0) > 0 ? until : null;
  }

  /** Ends the rollout unless a service still waits for it (services of a stopped customer do not). */
  async finishRollout(id: string): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update()
      .set({ rolloutState: 'idle', ...KEEP_UPDATED_AT })
      .where(
        `id = :id AND tenant_id = :tenantId AND rollout_state = 'running' AND NOT EXISTS (
          SELECT 1 FROM "billing_network_manager_preset_assignments" a WHERE a.preset_id = :id AND a.state = 'pending' AND NOT a.rollout_held)`,
        { id, tenantId: getRequiredTenantId() },
      )
      .execute();
  }

  /** Extends the own lease; null when it was lost (expired and taken by another replica). */
  async extendRollout(id: string, held: Date, leaseMs: number): Promise<Date | null> {
    const until = new Date(Date.now() + leaseMs);
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), rolloutLeaseUntil: held },
      { rolloutLeaseUntil: until, ...KEEP_UPDATED_AT },
    );

    return (result.affected ?? 0) > 0 ? until : null;
  }

  /** Gives the own lease back; the lease of another replica stays. */
  async releaseRollout(id: string, held: Date): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId(), rolloutLeaseUntil: held },
      { rolloutLeaseUntil: null, ...KEEP_UPDATED_AT },
    );
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
