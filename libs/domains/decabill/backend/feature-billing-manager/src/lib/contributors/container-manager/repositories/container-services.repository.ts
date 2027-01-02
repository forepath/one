import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from '@forepath/decabill/backend/util-contributor-host';
import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';

@Injectable()
export class ContainerServicesRepository {
  constructor(
    @InjectRepository(SubscriptionItemEntity)
    private readonly repository: Repository<SubscriptionItemEntity>,
  ) {}

  /** Running servers with Containers active, however they are reached (node agent or SSH). */
  async findCollectable(): Promise<SubscriptionItemEntity[]> {
    const qb = this.repository
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where("item.provisioning_status = 'active'")
      .andWhere("COALESCE(TRIM(item.provider_reference), '') <> ''")
      .andWhere('item.suspended_at IS NULL')
      .andWhere('sub.status IN (:...liveStatuses)', { liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
      .andWhere(
        `EXISTS (SELECT 1 FROM billing_subscription_addons sa INNER JOIN billing_addons addon ON addon.id = sa.addon_id
          WHERE sa.subscription_id = sub.id AND sa.status = 'active' AND addon.implementation_type = 'module'
          AND addon.module_key = :moduleKey AND addon.tenant_id = :addonTenantId)`,
        { moduleKey: CONTAINER_MANAGER_MODULE_KEY, addonTenantId: getRequiredTenantId() },
      );

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }
}
