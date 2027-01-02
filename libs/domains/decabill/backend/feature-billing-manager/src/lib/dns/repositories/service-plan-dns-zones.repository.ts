import type { DnsLabelMode } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ServicePlanDnsZoneEntity } from '../entities/service-plan-dns-zone.entity';

/** Platform zones offered per plan (every query is tenant-filtered). */
@Injectable()
export class ServicePlanDnsZonesRepository {
  constructor(
    @InjectRepository(ServicePlanDnsZoneEntity)
    private readonly repository: Repository<ServicePlanDnsZoneEntity>,
  ) {}

  async findByPlanId(planId: string): Promise<ServicePlanDnsZoneEntity[]> {
    return await this.repository.find({
      where: { planId, tenantId: getRequiredTenantId() },
      relations: { zone: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findByZoneId(zoneId: string): Promise<ServicePlanDnsZoneEntity[]> {
    return await this.repository.find({
      where: { zoneId, tenantId: getRequiredTenantId() },
      relations: { plan: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findByPlanAndZone(planId: string, zoneId: string): Promise<ServicePlanDnsZoneEntity | null> {
    return await this.repository.findOne({
      where: { planId, zoneId, tenantId: getRequiredTenantId() },
      relations: { zone: true },
    });
  }

  /** Replaces the plan offers of one zone. */
  async replaceForZone(zoneId: string, offers: Array<{ planId: string; labelMode: DnsLabelMode }>): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.manager.transaction(async (manager) => {
      await manager.delete(ServicePlanDnsZoneEntity, { zoneId, tenantId });

      if (offers.length > 0) {
        await manager.save(
          ServicePlanDnsZoneEntity,
          offers.map((offer) => manager.create(ServicePlanDnsZoneEntity, { ...offer, zoneId, tenantId })),
        );
      }
    });
  }

  /** Replaces the zone offers of one plan (the way back of {@link replaceForZone}). */
  async replaceForPlan(planId: string, offers: Array<{ zoneId: string; labelMode: DnsLabelMode }>): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.manager.transaction(async (manager) => {
      await manager.delete(ServicePlanDnsZoneEntity, { planId, tenantId });

      if (offers.length > 0) {
        await manager.save(
          ServicePlanDnsZoneEntity,
          offers.map((offer) => manager.create(ServicePlanDnsZoneEntity, { ...offer, planId, tenantId })),
        );
      }
    });
  }

  async deleteByZoneId(zoneId: string): Promise<void> {
    await this.repository.delete({ zoneId, tenantId: getRequiredTenantId() });
  }
}
