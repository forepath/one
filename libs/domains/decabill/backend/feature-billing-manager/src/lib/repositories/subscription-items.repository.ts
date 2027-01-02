import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from '@forepath/decabill/backend/util-contributor-host';
import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Not, Repository } from 'typeorm';

import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

@Injectable()
export class SubscriptionItemsRepository {
  constructor(
    @InjectRepository(SubscriptionItemEntity)
    private readonly repository: Repository<SubscriptionItemEntity>,
  ) {}

  async create(dto: Partial<SubscriptionItemEntity>): Promise<SubscriptionItemEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    const entity = await this.findByIdInTenant(id);

    await this.repository.remove(entity);
  }

  async updateProviderReference(id: string, providerReference: string): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    entity.providerReference = providerReference;
    // A new server has a new SSH host key: the next connection pins it (trust on first use).
    entity.sshHostKeyFingerprint = null;

    return await this.repository.save(entity);
  }

  /** Pinned SSH host key fingerprint of the item's server (`null` = not pinned yet). Internal callers only. */
  async findSshHostKeyFingerprint(id: string): Promise<string | null> {
    const row = await this.repository.findOne({ where: { id }, select: { id: true, sshHostKeyFingerprint: true } });

    return row?.sshHostKeyFingerprint ?? null;
  }

  /** Pins the fingerprint only while none is pinned (a concurrent first connection cannot overwrite it). */
  async pinSshHostKeyFingerprint(id: string, fingerprint: string): Promise<void> {
    await this.repository.update({ id, sshHostKeyFingerprint: IsNull() }, { sshHostKeyFingerprint: fingerprint });
  }

  /** Admin reset after a legitimate host key change (rebuild, restored image): the next connection pins anew. */
  async clearSshHostKeyFingerprint(id: string): Promise<void> {
    await this.repository.update({ id }, { sshHostKeyFingerprint: null });
  }

  async clearProviderReference(id: string): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    // null clears the column (TypeORM's save() skips undefined properties).
    entity.providerReference = null;

    return await this.repository.save(entity);
  }

  async updateProvisioningStatus(id: string, status: 'pending' | 'active' | 'failed'): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    entity.provisioningStatus = status as SubscriptionItemEntity['provisioningStatus'];

    if (status === 'active' && !entity.provisionedAt) {
      entity.provisionedAt = new Date();
    }

    return await this.repository.save(entity);
  }

  async findBySubscriptionIds(subscriptionIds: string[]): Promise<SubscriptionItemEntity[]> {
    if (subscriptionIds.length === 0) {
      return [];
    }

    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('item.subscription_id IN (:...subscriptionIds)', { subscriptionIds });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async findBySubscription(subscriptionId: string): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('item.subscription_id = :subscriptionId', { subscriptionId });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async findByIdWithRelations(id: string): Promise<SubscriptionItemEntity | null> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('item.id = :id', { id });

    applyUserTenantFilter(qb, 'user');

    return await qb.getOne();
  }

  async findByIdAndSubscriptionId(id: string, subscriptionId: string): Promise<SubscriptionItemEntity | null> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('item.id = :id', { id })
      .andWhere('item.subscription_id = :subscriptionId', { subscriptionId });

    applyUserTenantFilter(qb, 'user');

    return await qb.getOne();
  }

  async updateConfigSnapshot(id: string, configSnapshot: Record<string, unknown>): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    entity.configSnapshot = configSnapshot;

    return await this.repository.save(entity);
  }

  async updateServerInfoSnapshot(id: string, snapshot: Record<string, unknown>): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    entity.serverInfoSnapshot = snapshot;

    return await this.repository.save(entity);
  }

  async updateHostname(id: string, hostname: string | null): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    // `undefined` is skipped by `save`: write NULL explicitly so a released hostname is really cleared.
    await this.repository.update({ id: entity.id }, { hostname: hostname ?? (null as unknown as undefined) });
    entity.hostname = hostname ?? undefined;

    return entity;
  }

  async updateDisplayName(id: string, displayName: string | null): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    // Only this column: provisioning may write the same row at the same time (services can be named before they run).
    await this.repository.update({ id: entity.id }, { displayName });
    entity.displayName = displayName;

    return entity;
  }

  /** The user's current services (live subscriptions, not torn down), sorted by the name they are shown with. */
  async findServiceIdsOfUser(userId: string): Promise<string[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('sub.plan', 'plan')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .select('item.id', 'id')
      .where('sub.user_id = :userId', { userId })
      .andWhere('sub.status IN (:...statuses)', { statuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .andWhere("(item.provisioning_status <> 'active' OR coalesce(item.provider_reference, '') <> '')")
      .orderBy("lower(coalesce(nullif(trim(item.display_name), ''), plan.name))", 'ASC')
      .addOrderBy('item.created_at', 'ASC')
      .addOrderBy('item.id', 'ASC');

    applyUserTenantFilter(qb, 'user');

    return (await qb.getRawMany<{ id: string }>()).map((row) => row.id);
  }

  /** Items of the tenant with their subscription, whatever their state (any order). */
  async findByIdsWithSubscription(ids: readonly string[]): Promise<SubscriptionItemEntity[]> {
    if (ids.length === 0) return [];

    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.id IN (:...ids)', { ids: [...new Set(ids)] });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /** Services of the user with subscription and plan (any order). */
  async findServicesByIds(userId: string, ids: string[]): Promise<SubscriptionItemEntity[]> {
    if (ids.length === 0) return [];

    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoinAndSelect('sub.plan', 'plan')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('sub.user_id = :userId', { userId })
      .andWhere('item.id IN (:...ids)', { ids });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async updateSshPrivateKey(id: string, privateKeyPlain: string): Promise<SubscriptionItemEntity> {
    const entity = await this.findByIdInTenant(id);

    entity.sshPrivateKey = privateKeyPlain;

    return await this.repository.save(entity);
  }

  /** Records / clears a service suspension (columns only; provider calls happen in ServiceSuspensionService). */
  async updateSuspension(
    id: string,
    patch: Pick<
      SubscriptionItemEntity,
      'suspendedAt' | 'suspensionSource' | 'suspensionReason' | 'suspendedByUserId' | 'suspensionState'
    >,
  ): Promise<void> {
    await this.repository.update(id, patch);
  }

  /**
   * Claims an item for a suspension (only while it is not suspended): concurrent suspensions cannot both call the
   * provider and overwrite each other's saved power state. Resolves `false` when another suspension won.
   */
  async claimSuspension(
    id: string,
    claim: { suspendedAt: Date; source: string; reason: string | null; actorUserId: string | null },
  ): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `UPDATE billing_subscription_items
          SET suspended_at = $2, suspension_source = $3, suspension_reason = $4, suspended_by_user_id = $5,
              suspension_state = NULL, updated_at = now()
        WHERE id = $1 AND suspended_at IS NULL
        RETURNING id`,
      [id, claim.suspendedAt, claim.source, claim.reason, claim.actorUserId],
    );

    return (Array.isArray(rows[0]) ? rows[0] : rows).length > 0;
  }

  /** Stores the provider state of the suspension made at `suspendedAt` (no-op when it was lifted meanwhile). */
  async setSuspensionState(id: string, suspendedAt: Date, state: Record<string, unknown>): Promise<void> {
    await this.repository.query(
      `UPDATE billing_subscription_items SET suspension_state = $3, updated_at = now()
        WHERE id = $1 AND suspended_at = $2`,
      [id, suspendedAt, JSON.stringify(state)],
    );
  }

  /** Clears the suspension made at `suspendedAt` (claim release after a provider failure, or the lift itself). */
  async clearSuspension(id: string, suspendedAt: Date): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `UPDATE billing_subscription_items
          SET suspended_at = NULL, suspension_source = NULL, suspension_reason = NULL, suspended_by_user_id = NULL,
              suspension_state = NULL, updated_at = now()
        WHERE id = $1 AND suspended_at = $2
        RETURNING id`,
      [id, suspendedAt],
    );

    return (Array.isArray(rows[0]) ? rows[0] : rows).length > 0;
  }

  /** Provisioned items of a customer's live subscriptions in the current tenant (suspension by dunning). */
  async findLiveProvisionedByUserId(userId: string): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('sub.user_id = :userId', { userId })
      .andWhere('item.provisioning_status = :status', { status: 'active' })
      .andWhere('sub.status IN (:...liveStatuses)', { liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /**
   * Provisioned items (server created) of a customer's live subscriptions in the current tenant whose subscription has
   * an active add-on of the module `moduleKey` (one query; subscription and plan joined; capped).
   */
  async findLiveProvisionedWithActiveModule(
    userId: string,
    moduleKey: string,
    limit = 500,
  ): Promise<SubscriptionItemEntity[]> {
    if (!userId || !moduleKey) {
      return [];
    }

    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('sub.user_id = :userId', { userId })
      .andWhere('item.provisioning_status = :status', { status: 'active' })
      .andWhere("COALESCE(TRIM(item.provider_reference), '') <> ''")
      .andWhere('sub.status IN (:...liveStatuses)', { liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .andWhere(
        `EXISTS (SELECT 1 FROM billing_subscription_addons sa INNER JOIN billing_addons addon ON addon.id = sa.addon_id
          WHERE sa.subscription_id = sub.id AND sa.status = 'active' AND addon.implementation_type = 'module'
          AND addon.module_key = :moduleKey AND addon.tenant_id = :tenantId)`,
        { moduleKey },
      );

    applyUserTenantFilter(qb, 'user');

    return await qb.orderBy('sub.number', 'ASC').addOrderBy('item.created_at', 'ASC').take(limit).getMany();
  }

  /** Live, provisioned, not suspended services of every customer with the active add-on (with subscription and plan). */
  async findAllRunningWithActiveModule(moduleKey: string): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .leftJoinAndSelect('item.serviceType', 'st')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where("item.provisioning_status = 'active'")
      .andWhere("COALESCE(TRIM(item.provider_reference), '') <> ''")
      .andWhere('item.suspended_at IS NULL')
      .andWhere('sub.status IN (:...statuses)', { statuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .andWhere(
        `EXISTS (SELECT 1 FROM billing_subscription_addons sa INNER JOIN billing_addons addon ON addon.id = sa.addon_id
          WHERE sa.subscription_id = sub.id AND sa.status = 'active' AND addon.implementation_type = 'module'
          AND addon.module_key = :moduleKey AND addon.tenant_id = :tenantId)`,
        { moduleKey },
      );

    applyUserTenantFilter(qb, 'user');

    return await qb.orderBy('item.id', 'ASC').getMany();
  }

  /** Whether any item of the subscription is suspended (blocks customer actions on the whole subscription). */
  async hasSuspendedItem(subscriptionId: string): Promise<boolean> {
    return (
      (await this.repository
        .createQueryBuilder('item')
        .where('item.subscription_id = :subscriptionId', { subscriptionId })
        .andWhere('item.suspended_at IS NOT NULL')
        .getCount()) > 0
    );
  }

  /**
   * Atomically marks SSH access as granted. Returns true when this call claimed the reveal;
   * false when access was already granted (or the item is missing).
   * Callers must authorize the item (tenant + ownership) before invoking.
   */
  async claimSshAccessGranted(id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(SubscriptionItemEntity)
      .set({ sshAccessGrantedAt: new Date() })
      .where('id = :id', { id })
      .andWhere('ssh_access_granted_at IS NULL')
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /**
   * Returns provisioned subscription items that have an SSH private key and belong to an active subscription.
   * Used by the update scheduler to run docker compose pull/up over SSH.
   */
  async findProvisionedWithSshKey(): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .innerJoinAndSelect('item.serviceType', 'st')
      .where('item.provisioning_status = :status', { status: 'active' })
      .andWhere('item.provider_reference IS NOT NULL')
      .andWhere('item.ssh_private_key IS NOT NULL')
      // Suspended servers are powered off; nothing may run on them until the suspension ends.
      .andWhere('item.suspended_at IS NULL')
      .andWhere('sub.status = :subStatus', { subStatus: SubscriptionStatus.ACTIVE });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /**
   * Provisioned items with an SSH key on a live (not yet deprovisioned) subscription.
   * Used by contributor collect jobs such as Container Manager stats.
   */
  async findLiveProvisionedWithSshKey(): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .leftJoinAndSelect('item.serviceType', 'st')
      .where('item.provisioning_status = :status', { status: 'active' })
      .andWhere('item.provider_reference IS NOT NULL')
      .andWhere("item.provider_reference <> ''")
      .andWhere('item.ssh_private_key IS NOT NULL')
      .andWhere('item.suspended_at IS NULL')
      .andWhere('sub.status IN (:...liveStatuses)', {
        liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES],
      });

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /**
   * Returns items still awaiting provisioning: pending, without a provider reference, on an active
   * subscription. Used by the provisioning coordinator to enqueue provisioning unit jobs. The unit job
   * decides per item: server providers provision, everything else (no provider, providers without
   * provisioning) is marked active. The provider may come from the item's config snapshot, so it is not
   * filtered here.
   */
  async findPendingProvisioningIds(limit = 100): Promise<string[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .select('item.id', 'id')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.provisioning_status = :status', { status: 'pending' })
      .andWhere('item.provider_reference IS NULL')
      .andWhere('sub.status = :subStatus', { subStatus: SubscriptionStatus.ACTIVE })
      .orderBy('item.created_at', 'ASC')
      .take(limit);

    applyUserTenantFilter(qb, 'user');

    const rows = await qb.getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  /** Items whose hostname record lives in the given DNS zone (zone deletion guard). */
  async countByDnsZoneId(zoneId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.dns_zone_id = :zoneId', { zoneId })
      .andWhere('item.hostname IS NOT NULL');

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  /** Stores the zone (and provider record) of the hostname record. */
  async updateDnsTarget(id: string, dnsZoneId: string | null, dnsRecordRef: string | null): Promise<void> {
    const entity = await this.findByIdInTenant(id);

    await this.repository.update({ id: entity.id }, { dnsZoneId, dnsRecordRef });
  }

  /** Records a failed teardown attempt against the item's customer cloud account; returns the new attempt count. */
  async recordCustomerCloudTeardownFailure(id: string, attempts: number): Promise<void> {
    const entity = await this.findByIdInTenant(id);

    await this.repository.update({ id: entity.id }, { customerCloudTeardownAttempts: attempts });
  }

  /** The server could not be deleted in the customer's cloud account: it is left there (subscription ends anyway). */
  async markLeftInCustomerCloud(id: string, at: Date): Promise<void> {
    const entity = await this.findByIdInTenant(id);

    await this.repository.update({ id: entity.id }, { leftInCustomerCloudAt: at });
  }

  /**
   * The server is gone: clears its reference and the retry state. Bound to the reference that was deleted; resolves
   * `false` when another attempt already completed.
   */
  async completeServerTeardown(id: string, providerReference: string): Promise<boolean> {
    const entity = await this.findByIdInTenant(id);
    const result = await this.repository.update(
      { id: entity.id, providerReference },
      {
        providerReference: null,
        teardownAttempts: 0,
        teardownFailedAt: null,
        teardownNextAt: null,
        teardownLastError: null,
      },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Records a failed deletion and its next attempt; resolves `false` when the server is gone meanwhile. */
  async recordServerTeardownFailure(
    id: string,
    providerReference: string,
    failure: { attempts: number; failedAt: Date; nextAt: Date; error: string },
  ): Promise<boolean> {
    const entity = await this.findByIdInTenant(id);
    const result = await this.repository.update(
      { id: entity.id, providerReference },
      {
        teardownAttempts: failure.attempts,
        teardownFailedAt: failure.failedAt,
        teardownNextAt: failure.nextAt,
        teardownLastError: failure.error,
      },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Server deletions whose next attempt is due (all tenants, oldest first). */
  async findDueServerTeardowns(
    now: Date,
    limit: number,
  ): Promise<Array<{ itemId: string; subscriptionId: string; tenantId: string }>> {
    return await this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .select('item.id', 'itemId')
      .addSelect('sub.id', 'subscriptionId')
      .addSelect('user.tenant_id', 'tenantId')
      .where('item.teardown_next_at <= :now', { now })
      .andWhere('item.provider_reference IS NOT NULL')
      .orderBy('item.teardown_next_at', 'ASC')
      .limit(limit)
      .getRawMany();
  }

  /** Reserves a due deletion for one worker; resolves `false` when another one took it. */
  async claimServerTeardown(id: string, now: Date, until: Date): Promise<boolean> {
    const result = await this.repository.update(
      { id, teardownNextAt: LessThanOrEqual(now), providerReference: Not(IsNull()) },
      { teardownNextAt: until },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Items running in a customer cloud account (any lifecycle state) of the current tenant. */
  async countByCustomerCloudAccount(accountId: string, options: { liveOnly?: boolean } = {}): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.customer_cloud_account_id = :accountId', { accountId })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (options.liveOnly) {
      qb.andWhere('item.provider_reference IS NOT NULL').andWhere('sub.status <> :canceled', {
        canceled: SubscriptionStatus.CANCELED,
      });
    }

    return await qb.getCount();
  }

  private async findByIdInTenant(id: string): Promise<SubscriptionItemEntity> {
    const entity = await this.repository
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.id = :id', { id })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new Error(`Subscription item ${id} not found`);
    }

    return entity;
  }
}
