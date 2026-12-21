import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import type { NetworkFirewallRuleSpec } from '../utils/network-manager-validation.utils';

@Injectable()
export class NetworkManagerRulesRepository {
  constructor(
    @InjectRepository(NetworkManagerRuleEntity)
    private readonly repository: Repository<NetworkManagerRuleEntity>,
  ) {}

  /** Oldest first (the order of the nftables chain). */
  async findByItemId(itemId: string): Promise<NetworkManagerRuleEntity[]> {
    return await this.repository.find({
      where: { itemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndItemId(id: string, itemId: string): Promise<NetworkManagerRuleEntity | null> {
    return await this.repository.findOne({ where: { id, itemId, tenantId: getRequiredTenantId() } });
  }

  async countByItemId(itemId: string): Promise<number> {
    return await this.repository.count({ where: { itemId, tenantId: getRequiredTenantId() } });
  }

  /** New row with its id (not saved: the id goes into the host change first). */
  build(params: {
    subscriptionId: string;
    itemId: string;
    backend: string;
    spec: NetworkFirewallRuleSpec;
    isProtected?: boolean;
    id?: string;
  }): NetworkManagerRuleEntity {
    return this.repository.create({
      ...(params.id ? { id: params.id } : {}),
      tenantId: getRequiredTenantId(),
      subscriptionId: params.subscriptionId,
      itemId: params.itemId,
      backend: params.backend,
      spec: params.spec,
      isProtected: params.isProtected ?? false,
    });
  }

  async saveMany(rows: NetworkManagerRuleEntity[]): Promise<void> {
    if (rows.length > 0) {
      await this.repository.save(rows);
    }
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
