import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { getRequiredTenantId } from '../../utils/tenant-query.utils';
import type { DnsGrantScope } from '../constants/dns.constants';
import { DnsZoneGrantEntity } from '../entities/dns-zone-grant.entity';

/** Zone grants of the current tenant (every query is tenant-filtered). */
@Injectable()
export class DnsZoneGrantsRepository {
  constructor(
    @InjectRepository(DnsZoneGrantEntity)
    private readonly repository: Repository<DnsZoneGrantEntity>,
  ) {}

  async findBySubscriptionId(subscriptionId: string): Promise<DnsZoneGrantEntity[]> {
    return await this.repository.find({
      where: { subscriptionId, tenantId: getRequiredTenantId() },
      relations: { zone: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndSubscriptionId(id: string, subscriptionId: string): Promise<DnsZoneGrantEntity | null> {
    return await this.repository.findOne({
      where: { id, subscriptionId, tenantId: getRequiredTenantId() },
      relations: { zone: true },
    });
  }

  async findByIdAndSubscriptionIdOrThrow(id: string, subscriptionId: string): Promise<DnsZoneGrantEntity> {
    const grant = await this.findByIdAndSubscriptionId(id, subscriptionId);

    if (!grant) {
      throw new NotFoundException(`DNS zone grant ${id} not found`);
    }

    return grant;
  }

  async findByZoneId(zoneId: string): Promise<DnsZoneGrantEntity[]> {
    return await this.repository.find({ where: { zoneId, tenantId: getRequiredTenantId() } });
  }

  async existsByZoneAndLabel(zoneId: string, label: string): Promise<boolean> {
    return (await this.repository.count({ where: { zoneId, label, tenantId: getRequiredTenantId() } })) > 0;
  }

  async countBySubscriptionAndScope(subscriptionId: string, scope: DnsGrantScope): Promise<number> {
    return await this.repository.count({ where: { subscriptionId, scope, tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<DnsZoneGrantEntity>): Promise<DnsZoneGrantEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(grant: DnsZoneGrantEntity): Promise<DnsZoneGrantEntity> {
    if (grant.tenantId !== getRequiredTenantId()) {
      throw new NotFoundException(`DNS zone grant ${grant.id} not found`);
    }

    return await this.repository.save({
      id: grant.id,
      tenantId: grant.tenantId,
      subscriptionId: grant.subscriptionId,
      zoneId: grant.zoneId,
      scope: grant.scope,
      label: grant.label,
      access: grant.access,
      origin: grant.origin,
    } as DnsZoneGrantEntity);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
