import {
  type CustomerCloudAccountMode,
  normalizeCustomerCloudAccountMode,
} from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import type { DnsPlansApi } from '../../dns/types/dns-plans.types';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';

/** Tells the area dns what plans say about domains. Goes with the area catalog. */
@Injectable()
export class PlansOfDnsService implements DnsPlansApi {
  constructor(
    private readonly plans: ServicePlansRepository,
    @InjectRepository(ServicePlanEntity) private readonly rows: Repository<ServicePlanEntity>,
  ) {}

  async assertExists(planId: string): Promise<void> {
    await this.plans.findByIdOrThrow(planId);
  }

  async listNames(planIds: readonly string[]): Promise<Map<string, string>> {
    return new Map((await this.load(planIds)).map((plan) => [plan.id, plan.name]));
  }

  async listAccountModes(planIds: readonly string[]): Promise<Map<string, CustomerCloudAccountMode>> {
    return new Map(
      (await this.load(planIds)).map((plan) => [
        plan.id,
        normalizeCustomerCloudAccountMode(plan.customerDnsAccountMode),
      ]),
    );
  }

  private async load(
    planIds: readonly string[],
  ): Promise<Array<Pick<ServicePlanEntity, 'id' | 'name' | 'customerDnsAccountMode'>>> {
    if (planIds.length === 0) return [];

    return await this.rows.find({
      select: { id: true, name: true, customerDnsAccountMode: true },
      where: { id: In([...new Set(planIds)]), tenantId: getRequiredTenantId() },
    });
  }
}
