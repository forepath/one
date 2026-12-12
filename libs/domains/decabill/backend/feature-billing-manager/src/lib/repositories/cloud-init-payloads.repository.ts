import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { CloudInitPayloadEntity } from '../entities/cloud-init-payload.entity';
import { getRequiredTenantId } from '../utils/tenant-query.utils';

export interface CreateCloudInitPayloadData {
  subscriptionItemId: string;
  tokenHash: string;
  content: string;
  contentSha256: string;
  expiresAt: Date;
}

@Injectable()
export class CloudInitPayloadsRepository {
  constructor(
    @InjectRepository(CloudInitPayloadEntity)
    private readonly repository: Repository<CloudInitPayloadEntity>,
  ) {}

  async create(data: CreateCloudInitPayloadData): Promise<CloudInitPayloadEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  /** Payload of the current tenant that is not wiped yet (content included). */
  async findDeliverable(id: string): Promise<CloudInitPayloadEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId(), wipedAt: IsNull() } });
  }

  /** Latest payload of a subscription item, without content and token hash (delivery status only). */
  async findLatestForItem(subscriptionItemId: string): Promise<CloudInitPayloadEntity | null> {
    return await this.repository.findOne({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      select: {
        id: true,
        subscriptionItemId: true,
        expiresAt: true,
        fetchCount: true,
        fetchedAt: true,
        acknowledgedAt: true,
        wipedAt: true,
        createdAt: true,
      },
    });
  }

  /**
   * Counts one delivery atomically: only while the payload is not wiped, not expired and below `maxFetches`.
   * Returns false when the payload may not be delivered (anymore).
   */
  async registerFetch(id: string, maxFetches: number, now: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(CloudInitPayloadEntity)
      .set({
        fetchCount: () => 'fetch_count + 1',
        fetchedAt: () => 'COALESCE(fetched_at, :now)',
      })
      .where('id = :id', { id })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('wiped_at IS NULL')
      .andWhere('expires_at > :now', { now })
      .andWhere('fetch_count < :maxFetches', { maxFetches })
      .setParameter('now', now)
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /** Wipes content and token hash of one payload; `acknowledged` also records the stub's acknowledgement. */
  async wipe(id: string, now: Date, acknowledged: boolean): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(CloudInitPayloadEntity)
      .set({
        content: null,
        tokenHash: null,
        wipedAt: now,
        ...(acknowledged ? { acknowledgedAt: now } : {}),
      })
      .where('id = :id', { id })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('wiped_at IS NULL')
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /** Wipes every payload of a subscription item that still holds content (rollback / deprovision). */
  async wipeForItem(subscriptionItemId: string, now: Date): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update(CloudInitPayloadEntity)
      .set({ content: null, tokenHash: null, wipedAt: now })
      .where('subscription_item_id = :subscriptionItemId', { subscriptionItemId })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('wiped_at IS NULL')
      .execute();
  }

  /** Wipes expired payloads of every tenant (background cleanup). Returns the number of wiped rows. */
  async wipeExpired(now: Date): Promise<number> {
    const result = await this.repository
      .createQueryBuilder()
      .update(CloudInitPayloadEntity)
      .set({ content: null, tokenHash: null, wipedAt: now })
      .where('wiped_at IS NULL')
      .andWhere('expires_at <= :now', { now })
      .execute();

    return result.affected ?? 0;
  }
}
