import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Not, Repository } from 'typeorm';

import { NodeAgentEntity, type NodeAgentStatus } from '../entities/node-agent.entity';

@Injectable()
export class NodeAgentsRepository {
  constructor(
    @InjectRepository(NodeAgentEntity)
    private readonly repository: Repository<NodeAgentEntity>,
  ) {}

  async findById(id: string): Promise<NodeAgentEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findForItem(subscriptionItemId: string): Promise<NodeAgentEntity | null> {
    return await this.repository.findOne({ where: { subscriptionItemId, tenantId: getRequiredTenantId() } });
  }

  async findForItems(subscriptionItemIds: string[]): Promise<NodeAgentEntity[]> {
    if (subscriptionItemIds.length === 0) return [];

    return await this.repository.find({
      where: { subscriptionItemId: In(subscriptionItemIds), tenantId: getRequiredTenantId() },
    });
  }

  async findAwaitingByTokenHash(tokenHash: string): Promise<NodeAgentEntity | null> {
    return await this.repository.findOne({
      where: { enrollmentTokenHash: tokenHash, status: 'awaiting_enrollment', tenantId: getRequiredTenantId() },
    });
  }

  async list(params: { status?: NodeAgentStatus; skip: number; take: number }): Promise<[NodeAgentEntity[], number]> {
    return await this.repository.findAndCount({
      where: { tenantId: getRequiredTenantId(), ...(params.status ? { status: params.status } : {}) },
      order: { createdAt: 'DESC' },
      skip: params.skip,
      take: params.take,
    });
  }

  /**
   * One agent per item: a new enrollment replaces the previous agent of the item (re-installation). Returns the
   * row awaiting enrollment.
   */
  async upsertForEnrollment(params: {
    subscriptionItemId: string;
    enrollmentTokenHash: string;
    enrollmentExpiresAt: Date;
  }): Promise<NodeAgentEntity> {
    const tenantId = getRequiredTenantId();
    const existing = await this.findForItem(params.subscriptionItemId);

    if (existing) {
      await this.repository.update(
        { id: existing.id, tenantId },
        {
          status: 'awaiting_enrollment',
          enrollmentTokenHash: params.enrollmentTokenHash,
          enrollmentExpiresAt: params.enrollmentExpiresAt,
          identityPublicKey: null,
          previousIdentityPublicKey: null,
          identityRotatedAt: null,
          enrolledAt: null,
          revokedAt: null,
          connected: false,
          listenerPort: null,
          listenerFingerprint: null,
          listenerCertificate: null,
          lastProbeAt: null,
          lastProbeOk: null,
          offlineSince: null,
        },
      );

      return (await this.findById(existing.id)) as NodeAgentEntity;
    }

    return await this.repository.save(
      this.repository.create({
        tenantId,
        subscriptionItemId: params.subscriptionItemId,
        status: 'awaiting_enrollment',
        enrollmentTokenHash: params.enrollmentTokenHash,
        enrollmentExpiresAt: params.enrollmentExpiresAt,
      }),
    );
  }

  /** Redeems the token atomically: only one enrollment wins. */
  async completeEnrollment(id: string, tokenHash: string, identityPublicKey: string, now: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(NodeAgentEntity)
      .set({
        status: 'enrolled',
        enrollmentTokenHash: null,
        enrollmentExpiresAt: null,
        identityPublicKey,
        enrolledAt: now,
        identityRotatedAt: now,
      })
      .where('id = :id AND tenant_id = :tenantId AND status = :status AND enrollment_token_hash = :tokenHash', {
        id,
        tenantId: getRequiredTenantId(),
        status: 'awaiting_enrollment',
        tokenHash,
      })
      .andWhere('enrollment_expires_at > :now', { now })
      .execute();

    return (result.affected ?? 0) === 1;
  }

  async update(id: string, patch: Partial<NodeAgentEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, patch);
  }

  /** Key rotation: the new key becomes current, the old one stays accepted until the agent used the new one. */
  async rotateIdentity(id: string, currentKey: string, newKey: string, now: Date): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: 'enrolled', identityPublicKey: currentKey },
      { identityPublicKey: newKey, previousIdentityPublicKey: currentKey, identityRotatedAt: now },
    );

    return (result.affected ?? 0) === 1;
  }

  async clearPreviousIdentity(id: string): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId(), previousIdentityPublicKey: Not(IsNull()) },
      { previousIdentityPublicKey: null },
    );
  }

  /**
   * Marks the agent disconnected unless it connected again meanwhile (possibly on another API process): only the
   * session that set `last_connected_at` may clear the flag.
   */
  async markDisconnected(id: string, now: Date, connectedSince: Date | null): Promise<void> {
    if (!connectedSince) return;

    await this.repository
      .createQueryBuilder()
      .update(NodeAgentEntity)
      .set({ connected: false, lastDisconnectedAt: now })
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .andWhere('(last_connected_at IS NULL OR last_connected_at <= :connectedSince)', { connectedSince })
      .execute();
  }

  /** Enrolled agent that redeemed its token with this key shortly before (lost enrollment response). */
  async findRecentlyEnrolledByKey(identityPublicKey: string, since: Date): Promise<NodeAgentEntity | null> {
    return await this.repository
      .createQueryBuilder('agent')
      .where('agent.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('agent.status = :status', { status: 'enrolled' })
      .andWhere('agent.identity_public_key = :key', { key: identityPublicKey })
      .andWhere('agent.enrolled_at >= :since', { since })
      .getOne();
  }

  /** Every tenant: how many enrolled agents are connected, and how many are not. */
  async countByConnection(): Promise<{ online: number; offline: number }> {
    const [online, offline] = await Promise.all(
      [true, false].map((connected) => this.repository.count({ where: { status: 'enrolled', connected } })),
    );

    return { online, offline };
  }

  /** Every tenant: connections of a restarted API process are gone; reset their flags (marked offline by the job). */
  async markAllDisconnectedSeenBefore(cutoff: Date): Promise<number> {
    const result = await this.repository.update(
      { connected: true, lastSeenAt: LessThan(cutoff) },
      { connected: false },
    );

    return result.affected ?? 0;
  }

  /** Every tenant: enrolled agents silent since `cutoff` that were not reported offline yet. */
  async findNewlyOffline(cutoff: Date, limit = 500): Promise<NodeAgentEntity[]> {
    return await this.repository
      .createQueryBuilder('agent')
      .where('agent.status = :status', { status: 'enrolled' })
      .andWhere('agent.offline_since IS NULL')
      .andWhere('(agent.last_seen_at IS NULL OR agent.last_seen_at < :cutoff)', { cutoff })
      .andWhere('agent.enrolled_at < :cutoff', { cutoff })
      .orderBy('agent.last_seen_at', 'ASC', 'NULLS FIRST')
      .take(limit)
      .getMany();
  }

  /** Every tenant: enrollment windows that ran out. */
  async expireEnrollments(now: Date): Promise<number> {
    const result = await this.repository.update(
      { status: 'awaiting_enrollment', enrollmentExpiresAt: LessThan(now) },
      { enrollmentTokenHash: null },
    );

    return result.affected ?? 0;
  }
}
