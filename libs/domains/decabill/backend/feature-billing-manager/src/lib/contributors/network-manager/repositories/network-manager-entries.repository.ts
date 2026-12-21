import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { getRequiredTenantId } from '../../../utils/tenant-query.utils';
import { NetworkManagerEntryEntity, type NetworkManagerEntryKind } from '../entities/network-manager-entry.entity';

@Injectable()
export class NetworkManagerEntriesRepository {
  constructor(
    @InjectRepository(NetworkManagerEntryEntity)
    private readonly repository: Repository<NetworkManagerEntryEntity>,
  ) {}

  async findByItemId(itemId: string): Promise<NetworkManagerEntryEntity[]> {
    return await this.repository.find({
      where: { itemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndItemId(id: string, itemId: string): Promise<NetworkManagerEntryEntity | null> {
    return await this.repository.findOne({ where: { id, itemId, tenantId: getRequiredTenantId() } });
  }

  build(params: {
    subscriptionId: string;
    itemId: string;
    kind: NetworkManagerEntryKind;
    spec: Record<string, unknown>;
  }): NetworkManagerEntryEntity {
    return this.repository.create({
      tenantId: getRequiredTenantId(),
      subscriptionId: params.subscriptionId,
      itemId: params.itemId,
      kind: params.kind,
      spec: params.spec,
    });
  }

  async save(row: NetworkManagerEntryEntity): Promise<NetworkManagerEntryEntity> {
    return await this.repository.save(row);
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
