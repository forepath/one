import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import type {
  InterconnectMemberKind,
  InterconnectMemberStatus,
  InterconnectSyncStatus,
} from '../constants/interconnect.constants';
import { InterconnectMemberEntity } from '../entities/interconnect-member.entity';

export type InterconnectMemberCreate = Pick<
  InterconnectMemberEntity,
  'networkId' | 'kind' | 'name' | 'role' | 'ipv4Address'
> &
  Partial<
    Pick<
      InterconnectMemberEntity,
      | 'id'
      | 'subscriptionId'
      | 'itemId'
      | 'ipv6Address'
      | 'publicKey'
      | 'endpointHost'
      | 'listenPort'
      | 'status'
      | 'syncStatus'
    >
  >;

@Injectable()
export class InterconnectMembersRepository {
  constructor(
    @InjectRepository(InterconnectMemberEntity)
    private readonly repository: Repository<InterconnectMemberEntity>,
  ) {}

  async findById(id: string): Promise<InterconnectMemberEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: readonly string[]): Promise<InterconnectMemberEntity[]> {
    if (ids.length === 0) return [];

    return await this.repository.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findByIdAndNetworkId(id: string, networkId: string): Promise<InterconnectMemberEntity | null> {
    return await this.repository.findOne({ where: { id, networkId, tenantId: getRequiredTenantId() } });
  }

  /** Oldest first (stable allocation order). */
  async findByNetworkId(networkId: string): Promise<InterconnectMemberEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByNetworkIds(networkIds: readonly string[]): Promise<InterconnectMemberEntity[]> {
    if (networkIds.length === 0) return [];

    return await this.repository.find({
      where: { networkId: In([...networkIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  /** Memberships of one server (one per network). */
  async findByItemId(itemId: string): Promise<InterconnectMemberEntity[]> {
    return await this.repository.find({
      where: { itemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByItemIds(itemIds: readonly string[]): Promise<InterconnectMemberEntity[]> {
    if (itemIds.length === 0) return [];

    return await this.repository.find({ where: { itemId: In([...itemIds]), tenantId: getRequiredTenantId() } });
  }

  async findBySubscriptionId(subscriptionId: string): Promise<InterconnectMemberEntity[]> {
    return await this.repository.find({ where: { subscriptionId, tenantId: getRequiredTenantId() } });
  }

  async findByNetworkIdAndItemId(networkId: string, itemId: string): Promise<InterconnectMemberEntity | null> {
    return await this.repository.findOne({ where: { networkId, itemId, tenantId: getRequiredTenantId() } });
  }

  async findByStatuses(statuses: readonly InterconnectMemberStatus[]): Promise<InterconnectMemberEntity[]> {
    if (statuses.length === 0) return [];

    return await this.repository.find({
      where: { status: In([...statuses]), tenantId: getRequiredTenantId(), kind: 'server' },
      order: { updatedAt: 'ASC' },
    });
  }

  /** Server items that are member of at least one network (collect / reconcile jobs). */
  async findDistinctItemIds(): Promise<string[]> {
    const rows = await this.repository
      .createQueryBuilder('member')
      .select('DISTINCT member.item_id', 'itemId')
      .where('member.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('member.item_id IS NOT NULL')
      .getRawMany<{ itemId: string }>();

    return rows.map((row) => row.itemId);
  }

  async countByNetworkId(networkId: string, kind?: InterconnectMemberKind): Promise<number> {
    return await this.repository.count({
      where: { networkId, tenantId: getRequiredTenantId(), ...(kind ? { kind } : {}) },
    });
  }

  /** IPv4 overlay addresses taken in a network (allocation). */
  async findUsedAddresses(networkId: string): Promise<string[]> {
    const rows = await this.repository.find({
      select: { ipv4Address: true },
      where: { networkId, tenantId: getRequiredTenantId() },
    });

    return rows.map((row) => row.ipv4Address);
  }

  /** Members that reported a public key (external members always have one). */
  async findWithPublicKeyByNetworkId(networkId: string): Promise<InterconnectMemberEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId(), publicKey: Not(IsNull()) },
    });
  }

  build(params: InterconnectMemberCreate): InterconnectMemberEntity {
    return this.repository.create({
      ...(params.id ? { id: params.id } : {}),
      tenantId: getRequiredTenantId(),
      networkId: params.networkId,
      kind: params.kind,
      subscriptionId: params.subscriptionId ?? null,
      itemId: params.itemId ?? null,
      name: params.name,
      role: params.role,
      ipv4Address: params.ipv4Address,
      ipv6Address: params.ipv6Address ?? null,
      publicKey: params.publicKey ?? null,
      endpointHost: params.endpointHost ?? null,
      listenPort: params.listenPort ?? null,
      status: params.status ?? 'waiting',
      syncStatus: params.syncStatus ?? 'pending',
      error: null,
      lastSyncedAt: null,
    });
  }

  async save(entity: InterconnectMemberEntity): Promise<InterconnectMemberEntity> {
    return await this.repository.save(entity);
  }

  async saveMany(entities: InterconnectMemberEntity[]): Promise<void> {
    if (entities.length > 0) {
      await this.repository.save(entities);
    }
  }

  async updateState(
    id: string,
    patch: {
      status?: InterconnectMemberStatus;
      syncStatus?: InterconnectSyncStatus;
      error?: string | null;
      lastSyncedAt?: Date | null;
      publicKey?: string | null;
    },
  ): Promise<void> {
    const update: Partial<InterconnectMemberEntity> = {};

    if (patch.status !== undefined) update.status = patch.status;

    if (patch.syncStatus !== undefined) update.syncStatus = patch.syncStatus;

    if (patch.error !== undefined) update.error = patch.error ? patch.error.slice(0, 300) : null;

    if (patch.lastSyncedAt !== undefined) update.lastSyncedAt = patch.lastSyncedAt;

    if (patch.publicKey !== undefined) update.publicKey = patch.publicKey;

    if (Object.keys(update).length === 0) return;

    await this.repository.update({ id, tenantId: getRequiredTenantId() }, update);
  }

  /**
   * Moves a member to `status` only while it is in one of `from` (several API replicas, the reconcile job and the
   * background join race). Returns whether this call made the transition (publish webhooks only then).
   */
  async transitionStatus(
    id: string,
    from: readonly InterconnectMemberStatus[],
    status: InterconnectMemberStatus,
    extra: { error?: string | null; syncStatus?: InterconnectSyncStatus } = {},
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: In([...from]) },
      {
        status,
        ...(extra.error !== undefined ? { error: extra.error ? extra.error.slice(0, 300) : null } : {}),
        ...(extra.syncStatus !== undefined ? { syncStatus: extra.syncStatus } : {}),
      },
    );

    return (result.affected ?? 0) > 0;
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }

  async deleteByItemId(itemId: string): Promise<void> {
    await this.repository.delete({ itemId, tenantId: getRequiredTenantId() });
  }
}
