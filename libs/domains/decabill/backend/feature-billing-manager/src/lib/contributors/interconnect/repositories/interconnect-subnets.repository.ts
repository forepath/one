import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import type { InterconnectSubnetSource } from '../constants/interconnect.constants';
import { InterconnectSubnetEntity } from '../entities/interconnect-subnet.entity';

@Injectable()
export class InterconnectSubnetsRepository {
  constructor(
    @InjectRepository(InterconnectSubnetEntity)
    private readonly repository: Repository<InterconnectSubnetEntity>,
  ) {}

  async findByNetworkId(networkId: string): Promise<InterconnectSubnetEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByNetworkIds(networkIds: readonly string[]): Promise<InterconnectSubnetEntity[]> {
    if (networkIds.length === 0) return [];

    return await this.repository.find({
      where: { networkId: In([...networkIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByMemberId(memberId: string): Promise<InterconnectSubnetEntity[]> {
    return await this.repository.find({
      where: { memberId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndNetworkId(id: string, networkId: string): Promise<InterconnectSubnetEntity | null> {
    return await this.repository.findOne({ where: { id, networkId, tenantId: getRequiredTenantId() } });
  }

  async countByMemberId(memberId: string): Promise<number> {
    return await this.repository.count({ where: { memberId, tenantId: getRequiredTenantId() } });
  }

  build(params: {
    networkId: string;
    memberId: string;
    cidr: string;
    metric: number;
    source: InterconnectSubnetSource;
  }): InterconnectSubnetEntity {
    return this.repository.create({ tenantId: getRequiredTenantId(), ...params });
  }

  async save(entity: InterconnectSubnetEntity): Promise<InterconnectSubnetEntity> {
    return await this.repository.save(entity);
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
