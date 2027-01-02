import type { DnsGrantScope } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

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

  /** Grants of a zone with their service (subscription), oldest first. */
  async findByZoneIdWithSubscription(zoneId: string): Promise<DnsZoneGrantEntity[]> {
    return await this.repository.find({
      where: { zoneId, tenantId: getRequiredTenantId() },
      relations: { subscription: true, zone: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIdAndZoneId(id: string, zoneId: string): Promise<DnsZoneGrantEntity | null> {
    return await this.repository.findOne({
      where: { id, zoneId, tenantId: getRequiredTenantId() },
      relations: { zone: true, subscription: true },
    });
  }

  /** Grants on every service of a customer. */
  async findByUserId(userId: string): Promise<DnsZoneGrantEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), subscription: { userId } },
      relations: { zone: true, subscription: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findByZoneIds(zoneIds: string[]): Promise<DnsZoneGrantEntity[]> {
    if (zoneIds.length === 0) {
      return [];
    }

    return await this.repository.find({
      where: { zoneId: In(zoneIds), tenantId: getRequiredTenantId() },
      relations: { subscription: true },
      order: { createdAt: 'ASC' },
    });
  }

  async existsByZoneAndSubscription(zoneId: string, subscriptionId: string): Promise<boolean> {
    return (
      (await this.repository.count({
        where: { zoneId, subscriptionId, scope: 'zone', tenantId: getRequiredTenantId() },
      })) > 0
    );
  }

  /** Grants per zone and scope (admin zone list). */
  async countByZone(): Promise<Array<{ zoneId: string; scope: DnsGrantScope; count: number }>> {
    const rows: Array<{ zoneId: string; scope: DnsGrantScope; count: string }> = await this.repository
      .createQueryBuilder('zoneGrant')
      .select('zoneGrant.zone_id', 'zoneId')
      .addSelect('zoneGrant.scope', 'scope')
      .addSelect('COUNT(*)', 'count')
      .where('zoneGrant.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .groupBy('zoneGrant.zone_id')
      .addGroupBy('zoneGrant.scope')
      .getRawMany();

    return rows.map((row) => ({ ...row, count: Number(row.count) }));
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
