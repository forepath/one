import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NetworkManagerSummaryEntity } from '../entities/network-manager-summary.entity';

export interface NetworkManagerSummaryView {
  toolingInstalled: boolean;
  firewallBackend: string | null;
  ruleCount: number;
  interfaceCount: number;
  dockerDetected: boolean;
  lastCollectedAt: string;
}

@Injectable()
export class NetworkManagerSummariesRepository {
  constructor(
    @InjectRepository(NetworkManagerSummaryEntity)
    private readonly repository: Repository<NetworkManagerSummaryEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<NetworkManagerSummaryView | null> {
    const row = await this.repository.findOne({ where: { itemId, tenantId: getRequiredTenantId() } });

    if (!row) {
      return null;
    }

    return {
      toolingInstalled: row.toolingInstalled,
      firewallBackend: row.firewallBackend,
      ruleCount: row.ruleCount,
      interfaceCount: row.interfaceCount,
      dockerDetected: row.dockerDetected,
      lastCollectedAt: row.lastCollectedAt.toISOString(),
    };
  }

  async upsertSummary(
    params: Omit<NetworkManagerSummaryView, 'lastCollectedAt'> & {
      itemId: string;
      subscriptionId: string;
      lastCollectedAt: Date;
    },
  ): Promise<void> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ where: { itemId: params.itemId, tenantId } });
    const entity = existing ?? this.repository.create({ itemId: params.itemId, tenantId });

    entity.subscriptionId = params.subscriptionId;
    entity.toolingInstalled = params.toolingInstalled;
    entity.firewallBackend = params.firewallBackend;
    entity.ruleCount = params.ruleCount;
    entity.interfaceCount = params.interfaceCount;
    entity.dockerDetected = params.dockerDetected;
    entity.lastCollectedAt = params.lastCollectedAt;

    await this.repository.save(entity);
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
