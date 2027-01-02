import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from '@forepath/decabill/backend/util-contributor-host';
import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThan, Repository } from 'typeorm';

import { ServicePlanEntity } from '../../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { ALERT_MODULE_KEY } from '../constants/alert-manager.constants';
import { AlertHostSampleEntity } from '../entities/alert-incident.entity';
import type { AlertHostSample } from '../utils/alert-host-script.utils';

/** Services of the tenant with the active add-on, and the server metrics collected for them. */
@Injectable()
export class AlertServicesRepository {
  constructor(
    @InjectRepository(SubscriptionItemEntity)
    private readonly items: Repository<SubscriptionItemEntity>,
    @InjectRepository(AlertHostSampleEntity)
    private readonly samples: Repository<AlertHostSampleEntity>,
  ) {}

  /** Live, provisioned, not suspended services of every customer (with subscription and plan). */
  async findRunning(): Promise<SubscriptionItemEntity[]> {
    const qb = this.items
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
        { moduleKey: ALERT_MODULE_KEY },
      );

    applyUserTenantFilter(qb, 'user');

    return await qb.orderBy('item.id', 'ASC').getMany();
  }

  /** Which of the services are suspended. */
  async findSuspendedIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();

    const qb = this.items
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('item.id IN (:...ids)', { ids: [...ids] })
      .andWhere('item.suspended_at IS NOT NULL');

    applyUserTenantFilter(qb, 'user');

    return new Set((await qb.getMany()).map((item) => item.id));
  }

  async findPlanName(planId: string): Promise<string | null> {
    const plan = await this.items.manager.findOne(ServicePlanEntity, {
      where: { id: planId, tenantId: getRequiredTenantId() },
      select: { id: true, name: true },
    });

    return plan?.name ?? null;
  }

  async addSample(subscriptionItemId: string, collectedAt: Date, metrics: AlertHostSample): Promise<void> {
    await this.samples.insert({ subscriptionItemId, collectedAt, metrics, tenantId: getRequiredTenantId() });
  }

  async findSamples(subscriptionItemId: string, from: Date, to: Date): Promise<AlertHostSampleEntity[]> {
    return await this.samples.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId(), collectedAt: Between(from, to) },
      order: { collectedAt: 'ASC' },
      take: 20_000,
    });
  }

  async deleteSamplesBefore(before: Date): Promise<void> {
    await this.samples.delete({ tenantId: getRequiredTenantId(), collectedAt: LessThan(before) });
  }
}
