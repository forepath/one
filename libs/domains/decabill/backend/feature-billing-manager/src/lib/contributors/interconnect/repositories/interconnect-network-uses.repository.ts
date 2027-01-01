import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import {
  InterconnectNetworkUseEntity,
  type InterconnectNetworkUsePort,
} from '../entities/interconnect-network-use.entity';

export interface InterconnectNetworkUseInput {
  networkId: string;
  moduleKey: string;
  ref: string;
  label: string;
  memberIds: string[];
  ports: InterconnectNetworkUsePort[];
}

@Injectable()
export class InterconnectNetworkUsesRepository {
  constructor(
    @InjectRepository(InterconnectNetworkUseEntity)
    private readonly repository: Repository<InterconnectNetworkUseEntity>,
  ) {}

  async findByNetworkIds(networkIds: readonly string[]): Promise<InterconnectNetworkUseEntity[]> {
    if (networkIds.length === 0) return [];

    return await this.repository.find({
      where: { networkId: In([...networkIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByRef(moduleKey: string, ref: string): Promise<InterconnectNetworkUseEntity | null> {
    return await this.repository.findOne({ where: { moduleKey, ref, tenantId: getRequiredTenantId() } });
  }

  async upsert(input: InterconnectNetworkUseInput): Promise<InterconnectNetworkUseEntity> {
    const existing = await this.findByRef(input.moduleKey, input.ref);

    return await this.repository.save(
      existing ? Object.assign(existing, input) : this.repository.create({ ...input, tenantId: getRequiredTenantId() }),
    );
  }

  async deleteByRef(moduleKey: string, ref: string): Promise<void> {
    await this.repository.delete({ moduleKey, ref, tenantId: getRequiredTenantId() });
  }
}
