import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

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
    ownerModule?: string | null;
    ownerRef?: string | null;
    presetAssignmentId?: string | null;
    presetRuleId?: string | null;
  }): NetworkManagerRuleEntity {
    return this.repository.create({
      ...(params.id ? { id: params.id } : {}),
      tenantId: getRequiredTenantId(),
      subscriptionId: params.subscriptionId,
      itemId: params.itemId,
      backend: params.backend,
      spec: params.spec,
      isProtected: params.isProtected ?? false,
      ownerModule: params.ownerModule ?? null,
      ownerRef: params.ownerRef ?? null,
      presetAssignmentId: params.presetAssignmentId ?? null,
      presetRuleId: params.presetRuleId ?? null,
    });
  }

  /** Hands a rule over to a preset (it covers the same rule), or back to the service (null). */
  async setPreset(id: string, preset: { assignmentId: string; ruleId: string } | null): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId() },
      { presetAssignmentId: preset?.assignmentId ?? null, presetRuleId: preset?.ruleId ?? null },
    );
  }

  async saveMany(rows: NetworkManagerRuleEntity[]): Promise<void> {
    if (rows.length > 0) {
      await this.repository.save(rows);
    }
  }

  /** One after another: the order of the rules is the order of their creation times. */
  async saveInOrder(rows: readonly NetworkManagerRuleEntity[]): Promise<void> {
    for (const row of rows) {
      await this.repository.save(row);
    }
  }

  async deleteByIds(ids: readonly string[]): Promise<void> {
    if (ids.length > 0) {
      await this.repository.delete({ id: In([...ids]), tenantId: getRequiredTenantId() });
    }
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  /** Rows of an owning module on one service (optionally one reference only). */
  async findByItemIdAndOwner(
    itemId: string,
    ownerModule: string,
    ownerRef?: string,
  ): Promise<NetworkManagerRuleEntity[]> {
    return await this.repository.find({
      where: { itemId, ownerModule, ...(ownerRef !== undefined ? { ownerRef } : {}), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  /** DB only (subscription teardown: the server is deleted right after). */
  async deleteByItemIdAndOwner(itemId: string, ownerModule: string, ownerRef?: string): Promise<void> {
    await this.repository.delete({
      itemId,
      ownerModule,
      ...(ownerRef !== undefined ? { ownerRef } : {}),
      tenantId: getRequiredTenantId(),
    });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
