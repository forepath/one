import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UpdateManagerSummaryEntity } from '../entities/update-manager-summary.entity';

export interface UpdateManagerSummaryInput {
  itemId: string;
  subscriptionId: string;
  osId: string | null;
  osVersion: string | null;
  managers: Array<{ manager: string; pendingCount: number; securityCount: number }>;
  pendingCount: number;
  securityCount: number;
  rebootRequired: boolean;
  automaticUpdates: string | null;
  toolingInstalled: boolean;
  lastCheckedAt: Date;
}

@Injectable()
export class UpdateManagerSummariesRepository {
  constructor(
    @InjectRepository(UpdateManagerSummaryEntity)
    private readonly repository: Repository<UpdateManagerSummaryEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<UpdateManagerSummaryEntity | null> {
    return await this.repository.findOne({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  async upsert(input: UpdateManagerSummaryInput): Promise<void> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ where: { itemId: input.itemId, tenantId } });
    const entity = existing ?? this.repository.create({ itemId: input.itemId, tenantId });

    Object.assign(entity, { ...input, tenantId });
    await this.repository.save(entity);
  }
}
