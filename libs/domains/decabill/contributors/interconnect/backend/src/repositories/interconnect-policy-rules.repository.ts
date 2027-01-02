import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { InterconnectPolicyRuleEntity } from '../entities/interconnect-policy-rule.entity';
import type { InterconnectPolicyRuleSpec } from '../types/interconnect-validation.types';

@Injectable()
export class InterconnectPolicyRulesRepository {
  constructor(
    @InjectRepository(InterconnectPolicyRuleEntity)
    private readonly repository: Repository<InterconnectPolicyRuleEntity>,
  ) {}

  /** In evaluation order. */
  async listByNetworkId(networkId: string): Promise<InterconnectPolicyRuleEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { position: 'ASC' },
    });
  }

  async listByNetworkIds(networkIds: readonly string[]): Promise<InterconnectPolicyRuleEntity[]> {
    if (networkIds.length === 0) return [];

    return await this.repository.find({
      where: { networkId: In([...networkIds]), tenantId: getRequiredTenantId() },
      order: { position: 'ASC' },
    });
  }

  /** Replaces the whole ordered policy of a network in one transaction. */
  async replaceForNetwork(
    networkId: string,
    rules: readonly InterconnectPolicyRuleSpec[],
  ): Promise<InterconnectPolicyRuleEntity[]> {
    const tenantId = getRequiredTenantId();

    return await this.repository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(InterconnectPolicyRuleEntity);

      await repository.delete({ networkId, tenantId });

      if (rules.length === 0) return [];

      return await repository.save(
        rules.map((rule, position) => repository.create({ tenantId, networkId, position, ...rule })),
      );
    });
  }

  /** Removes rules that point at a member or subnet that is gone (they would never match again). */
  async deleteByRef(networkId: string, ref: string): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.delete({ networkId, tenantId, sourceRef: ref });
    await this.repository.delete({ networkId, tenantId, destinationRef: ref });
  }
}
