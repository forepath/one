import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { SubscriptionAddonEntity, SubscriptionAddonStatus } from '../entities/subscription-addon.entity';

@Injectable()
export class SubscriptionAddonsRepository {
  constructor(
    @InjectRepository(SubscriptionAddonEntity)
    private readonly repository: Repository<SubscriptionAddonEntity>,
  ) {}

  async findByIdOrThrow(id: string): Promise<SubscriptionAddonEntity> {
    const entity = await this.repository.findOne({ where: { id }, relations: { addon: true } });

    if (!entity) {
      throw new NotFoundException(`Subscription addon with ID ${id} not found`);
    }

    return entity;
  }

  async findBySubscriptionId(subscriptionId: string): Promise<SubscriptionAddonEntity[]> {
    return await this.repository.find({
      where: { subscriptionId },
      relations: { addon: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findActiveBySubscriptionId(subscriptionId: string): Promise<SubscriptionAddonEntity[]> {
    return await this.repository.find({
      where: { subscriptionId, status: In(['pending', 'active'] as SubscriptionAddonStatus[]) },
      relations: { addon: true },
      order: { createdAt: 'ASC' },
    });
  }

  /** Add-ons of the period charge: the running ones, and after the subscription ended those that ran until then. */
  async findBillableBySubscriptionId(subscriptionId: string): Promise<SubscriptionAddonEntity[]> {
    return await this.repository.find({
      where: [
        { subscriptionId, status: In(['pending', 'active'] as SubscriptionAddonStatus[]) },
        { subscriptionId, endedWithSubscription: true },
      ],
      order: { createdAt: 'ASC' },
    });
  }

  async createMany(rows: Partial<SubscriptionAddonEntity>[]): Promise<SubscriptionAddonEntity[]> {
    if (rows.length === 0) {
      return [];
    }

    const entities = this.repository.create(rows);

    return await this.repository.save(entities);
  }

  async update(id: string, dto: Partial<SubscriptionAddonEntity>): Promise<SubscriptionAddonEntity> {
    const entity = await this.findByIdOrThrow(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  async save(entity: SubscriptionAddonEntity): Promise<SubscriptionAddonEntity> {
    return await this.repository.save(entity);
  }

  /**
   * Module keys (of `candidates`) with at least one pending or active add-on row on a subscription of `userId` whose
   * catalog add-on is a module add-on of the current tenant. Used for add-on navigation entry visibility.
   */
  async findActiveModuleKeysForUser(userId: string, candidates: readonly string[]): Promise<string[]> {
    if (!userId || candidates.length === 0) {
      return [];
    }

    const rows: { moduleKey: string | null }[] = await this.repository
      .createQueryBuilder('sa')
      .innerJoin('sa.subscription', 'subscription')
      .innerJoin('sa.addon', 'addon')
      .select('DISTINCT addon.module_key', 'moduleKey')
      .where('subscription.user_id = :userId', { userId })
      .andWhere('addon.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere("addon.implementation_type = 'module'")
      .andWhere('addon.module_key IN (:...candidates)', { candidates: [...candidates] })
      .andWhere('sa.status IN (:...statuses)', { statuses: ['pending', 'active'] as SubscriptionAddonStatus[] })
      .getRawMany();

    return rows.map((row) => row.moduleKey).filter((key): key is string => typeof key === 'string' && key.length > 0);
  }

  /** Module keys (of `candidates`) with at least one pending / active subscription add-on in the current tenant. */
  async findActiveModuleKeysInTenant(candidates: readonly string[]): Promise<string[]> {
    if (candidates.length === 0) {
      return [];
    }

    const rows: { moduleKey: string | null }[] = await this.repository
      .createQueryBuilder('sa')
      .innerJoin('sa.addon', 'addon')
      .select('DISTINCT addon.module_key', 'moduleKey')
      .where('addon.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere("addon.implementation_type = 'module'")
      .andWhere('addon.module_key IN (:...candidates)', { candidates: [...candidates] })
      .andWhere('sa.status IN (:...statuses)', { statuses: ['pending', 'active'] as SubscriptionAddonStatus[] })
      .getRawMany();

    return rows.map((row) => row.moduleKey).filter((key): key is string => typeof key === 'string' && key.length > 0);
  }

  /**
   * Active add-on rows (with their catalog add-on) of one module on live subscriptions of `userId` in the current
   * tenant (module-wide customer settings such as Interconnect's read-only access).
   */
  async findActiveModuleRowsForUser(userId: string, moduleKey: string): Promise<SubscriptionAddonEntity[]> {
    if (!userId || !moduleKey) {
      return [];
    }

    return await this.repository
      .createQueryBuilder('sa')
      .innerJoin('sa.subscription', 'subscription')
      .innerJoinAndSelect('sa.addon', 'addon')
      .where('subscription.user_id = :userId', { userId })
      .andWhere('subscription.status IN (:...live)', { live: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .andWhere('addon.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere("addon.implementation_type = 'module'")
      .andWhere('addon.module_key = :moduleKey', { moduleKey })
      .andWhere('sa.status = :status', { status: 'active' as SubscriptionAddonStatus })
      .orderBy('sa.created_at', 'ASC')
      .take(500)
      .getMany();
  }

  async countByAddonId(addonId: string): Promise<number> {
    return await this.repository.count({ where: { addonId } });
  }
}
