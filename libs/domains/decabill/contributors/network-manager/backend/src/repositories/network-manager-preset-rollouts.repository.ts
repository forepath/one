import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NetworkManagerPresetRolloutEntity } from '../entities/network-manager-preset-rollout.entity';

@Injectable()
export class NetworkManagerPresetRolloutsRepository {
  constructor(
    @InjectRepository(NetworkManagerPresetRolloutEntity)
    private readonly repository: Repository<NetworkManagerPresetRolloutEntity>,
  ) {}

  async listByPresetId(presetId: string): Promise<NetworkManagerPresetRolloutEntity[]> {
    return await this.repository.find({ where: { presetId, tenantId: getRequiredTenantId() } });
  }

  async findOne(presetId: string, ownerUserId: string): Promise<NetworkManagerPresetRolloutEntity | null> {
    return await this.repository.findOne({ where: { presetId, ownerUserId, tenantId: getRequiredTenantId() } });
  }

  async save(
    presetId: string,
    ownerUserId: string,
    changes: Partial<Pick<NetworkManagerPresetRolloutEntity, 'attemptedAt' | 'failedAt'>>,
  ): Promise<void> {
    await this.repository.upsert({ presetId, ownerUserId, tenantId: getRequiredTenantId(), ...changes }, [
      'presetId',
      'ownerUserId',
    ]);
  }
}
