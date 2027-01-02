import type { NetworkManagerChangeStatus } from '@decabill/network-manager-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import { NetworkManagerChangeEntity } from '../entities/network-manager-change.entity';

@Injectable()
export class NetworkManagerChangesRepository {
  constructor(
    @InjectRepository(NetworkManagerChangeEntity)
    private readonly repository: Repository<NetworkManagerChangeEntity>,
  ) {}

  async create(params: {
    subscriptionId: string;
    itemId: string;
    kind: string;
    details: Record<string, unknown>;
    actorUserId: string | null;
    asAdmin: boolean;
  }): Promise<NetworkManagerChangeEntity> {
    return await this.repository.save(
      this.repository.create({
        tenantId: getRequiredTenantId(),
        subscriptionId: params.subscriptionId,
        itemId: params.itemId,
        kind: params.kind,
        status: 'pending',
        details: params.details,
        actorUserId: params.actorUserId,
        asAdmin: params.asAdmin,
        error: null,
        confirmedAt: null,
      }),
    );
  }

  /**
   * Moves a change to `status` only while it is in one of `from` (several API replicas, the collect job and the
   * console poll reconcile concurrently). Returns whether this call made the transition (publish webhooks only then).
   */
  async transitionStatus(
    id: string,
    from: NetworkManagerChangeStatus[],
    status: NetworkManagerChangeStatus,
    extra: { error?: string | null; confirmedAt?: Date | null } = {},
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: In(from) },
      {
        status,
        ...(extra.error !== undefined ? { error: extra.error ? extra.error.slice(0, 300) : null } : {}),
        ...(extra.confirmedAt !== undefined ? { confirmedAt: extra.confirmedAt } : {}),
      },
    );

    return (result.affected ?? 0) > 0;
  }

  async listRecentByItemId(itemId: string, limit = 20): Promise<NetworkManagerChangeEntity[]> {
    return await this.repository.find({
      where: { itemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  /** Changes of the item still open: waiting for their rollback, or `pending` since before `pendingBefore`. */
  async listOpenByItemId(itemId: string, pendingBefore: Date): Promise<NetworkManagerChangeEntity[]> {
    const tenantId = getRequiredTenantId();

    return await this.repository.find({
      where: [
        { itemId, tenantId, status: 'rollback_pending' },
        { itemId, tenantId, status: 'pending', createdAt: LessThan(pendingBefore) },
      ],
    });
  }

  async listByIdsAndItemId(ids: readonly string[], itemId: string): Promise<NetworkManagerChangeEntity[]> {
    if (ids.length === 0) return [];

    return await this.repository.find({ where: { id: In([...ids]), itemId, tenantId: getRequiredTenantId() } });
  }

  /** Retention over the whole tenant (also services whose add-on is gone); open changes are kept. */
  async deleteFinishedOlderThan(before: Date): Promise<void> {
    await this.repository.delete({
      tenantId: getRequiredTenantId(),
      createdAt: LessThan(before),
      status: In(['applied', 'rolled_back', 'failed']),
    });
  }

  async deleteBySubscriptionId(subscriptionId: string): Promise<void> {
    await this.repository.delete({ subscriptionId, tenantId: getRequiredTenantId() });
  }
}
