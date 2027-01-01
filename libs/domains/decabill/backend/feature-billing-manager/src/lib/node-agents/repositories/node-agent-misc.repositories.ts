import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, IsNull, LessThan, Repository } from 'typeorm';

import { NodeAgentMetricSampleEntity } from '../entities/node-agent-metric-sample.entity';
import { NodeAgentServerKeyEntity } from '../entities/node-agent-server-key.entity';

@Injectable()
export class NodeAgentServerKeysRepository {
  constructor(
    @InjectRepository(NodeAgentServerKeyEntity)
    private readonly repository: Repository<NodeAgentServerKeyEntity>,
  ) {}

  async findActive(tenantId: string): Promise<NodeAgentServerKeyEntity | null> {
    return await this.repository.findOne({ where: { tenantId, retiredAt: IsNull() }, order: { createdAt: 'ASC' } });
  }

  async create(tenantId: string, publicKey: string, privateKeyPem: string): Promise<NodeAgentServerKeyEntity> {
    return await this.repository.save(this.repository.create({ tenantId, publicKey, privateKeyPem }));
  }
}

@Injectable()
export class NodeAgentMetricSamplesRepository {
  constructor(
    @InjectRepository(NodeAgentMetricSampleEntity)
    private readonly repository: Repository<NodeAgentMetricSampleEntity>,
  ) {}

  async add(params: {
    subscriptionItemId: string;
    nodeAgentId: string;
    collectedAt: Date;
    metrics: HostMetricsSnapshot;
  }): Promise<void> {
    await this.repository.insert({ ...params, tenantId: getRequiredTenantId() });
  }

  async findInRange(subscriptionItemId: string, from: Date, to: Date): Promise<NodeAgentMetricSampleEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId(), collectedAt: Between(from, to) },
      order: { collectedAt: 'ASC' },
      take: 20_000,
    });
  }

  /** Every tenant. */
  async deleteOlderThan(cutoff: Date): Promise<number> {
    const result = await this.repository.delete({ collectedAt: LessThan(cutoff) });

    return result.affected ?? 0;
  }
}
