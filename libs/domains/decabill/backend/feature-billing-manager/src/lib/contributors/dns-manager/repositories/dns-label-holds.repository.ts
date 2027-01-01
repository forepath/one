import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, Repository } from 'typeorm';

import { DnsLabelHoldEntity } from '../entities/dns-label-hold.entity';

/** Holds on generated subdomain labels of the current tenant (every query is tenant-filtered). */
@Injectable()
export class DnsLabelHoldsRepository {
  constructor(
    @InjectRepository(DnsLabelHoldEntity)
    private readonly repository: Repository<DnsLabelHoldEntity>,
  ) {}

  /** The live hold of a label, if any. */
  async findActive(zoneId: string, label: string, now = new Date()): Promise<DnsLabelHoldEntity | null> {
    return await this.repository.findOne({
      where: { zoneId, label, tenantId: getRequiredTenantId(), expiresAt: MoreThan(now) },
    });
  }

  /** Replaces the service's hold in a zone (one at a time) and drops expired holds of the zone. */
  async replace(data: {
    zoneId: string;
    label: string;
    subscriptionId: string;
    expiresAt: Date;
  }): Promise<DnsLabelHoldEntity> {
    const tenantId = getRequiredTenantId();

    await this.repository.delete({ zoneId: data.zoneId, subscriptionId: data.subscriptionId, tenantId });
    await this.repository.delete({ zoneId: data.zoneId, tenantId, expiresAt: LessThanOrEqual(new Date()) });

    return await this.repository.save(this.repository.create({ ...data, tenantId }));
  }

  async release(zoneId: string, label: string, subscriptionId: string): Promise<void> {
    await this.repository.delete({ zoneId, label, subscriptionId, tenantId: getRequiredTenantId() });
  }
}
