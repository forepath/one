import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { InterconnectBgpPeerEntity } from '../entities/interconnect-bgp-peer.entity';

@Injectable()
export class InterconnectBgpPeersRepository {
  constructor(
    @InjectRepository(InterconnectBgpPeerEntity)
    private readonly repository: Repository<InterconnectBgpPeerEntity>,
  ) {}

  async findByNetworkId(networkId: string): Promise<InterconnectBgpPeerEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByMemberIds(memberIds: readonly string[]): Promise<InterconnectBgpPeerEntity[]> {
    if (memberIds.length === 0) return [];

    return await this.repository.find({
      where: { memberId: In([...memberIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndNetworkId(id: string, networkId: string): Promise<InterconnectBgpPeerEntity | null> {
    return await this.repository.findOne({ where: { id, networkId, tenantId: getRequiredTenantId() } });
  }

  async countByMemberId(memberId: string): Promise<number> {
    return await this.repository.count({ where: { memberId, tenantId: getRequiredTenantId() } });
  }

  build(params: {
    networkId: string;
    memberId: string;
    peerAddress: string;
    peerAsn: number;
    passwordSet: boolean;
    bfd: boolean;
    description: string;
  }): InterconnectBgpPeerEntity {
    return this.repository.create({ tenantId: getRequiredTenantId(), ...params });
  }

  async save(entity: InterconnectBgpPeerEntity): Promise<InterconnectBgpPeerEntity> {
    return await this.repository.save(entity);
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
