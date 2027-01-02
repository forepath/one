import type { NetworkManagerEntryKind } from '@decabill/network-manager-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';

@Injectable()
export class NetworkManagerEntriesRepository {
  constructor(
    @InjectRepository(NetworkManagerEntryEntity)
    private readonly repository: Repository<NetworkManagerEntryEntity>,
  ) {}

  async listByItemId(itemId: string): Promise<NetworkManagerEntryEntity[]> {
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
    ownerModule?: string | null;
    ownerRef?: string | null;
  }): NetworkManagerEntryEntity {
    return this.repository.create({
      tenantId: getRequiredTenantId(),
      subscriptionId: params.subscriptionId,
      itemId: params.itemId,
      kind: params.kind,
      spec: params.spec,
      ownerModule: params.ownerModule ?? null,
      ownerRef: params.ownerRef ?? null,
    });
  }

  async save(row: NetworkManagerEntryEntity): Promise<NetworkManagerEntryEntity> {
    return await this.repository.save(row);
  }

  async saveMany(rows: NetworkManagerEntryEntity[]): Promise<void> {
    if (rows.length > 0) {
      await this.repository.save(rows);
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
  async listByItemIdAndOwner(
    itemId: string,
    ownerModule: string,
    ownerRef?: string,
  ): Promise<NetworkManagerEntryEntity[]> {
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
