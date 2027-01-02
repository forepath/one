import type { DnsZoneKind } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import { DnsZoneEntity } from '../entities/dns-zone.entity';

export interface DnsZoneListFilter {
  kind?: DnsZoneKind;
  search?: string;
  ownerUserId?: string;
}

/** Zones of the current tenant (every query is tenant-filtered). */
@Injectable()
export class DnsZonesRepository {
  constructor(
    @InjectRepository(DnsZoneEntity)
    private readonly repository: Repository<DnsZoneEntity>,
  ) {}

  async findAll(filter: DnsZoneListFilter = {}): Promise<DnsZoneEntity[]> {
    const qb = this.repository
      .createQueryBuilder('zone')
      .where('zone.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('zone.kind', 'DESC')
      .addOrderBy('zone.name', 'ASC');

    if (filter.kind) {
      qb.andWhere('zone.kind = :kind', { kind: filter.kind });
    }

    if (filter.ownerUserId) {
      qb.andWhere('zone.owner_user_id = :ownerUserId', { ownerUserId: filter.ownerUserId });
    }

    const search = filter.search?.trim().toLowerCase();

    if (search) {
      qb.andWhere('(zone.name ILIKE :search OR zone.provider_zone_ref ILIKE :search)', {
        search: `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`,
      });
    }

    return await qb.getMany();
  }

  async findById(id: string): Promise<DnsZoneEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIdOrThrow(id: string): Promise<DnsZoneEntity> {
    const zone = await this.findById(id);

    if (!zone) {
      throw new NotFoundException(`DNS zone ${id} not found`);
    }

    return zone;
  }

  async findByIds(ids: string[]): Promise<DnsZoneEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    return await this.repository.find({ where: { id: In(ids), tenantId: getRequiredTenantId() } });
  }

  async findByName(name: string): Promise<DnsZoneEntity | null> {
    return await this.repository.findOne({ where: { name, tenantId: getRequiredTenantId() } });
  }

  async findServiceHostnameZone(): Promise<DnsZoneEntity | null> {
    return await this.repository.findOne({
      where: { isServiceHostnameZone: true, tenantId: getRequiredTenantId() },
    });
  }

  /** Domains of one customer, by name. */
  async findByOwner(ownerUserId: string): Promise<DnsZoneEntity[]> {
    return await this.repository.find({
      where: { ownerUserId, kind: 'customer', tenantId: getRequiredTenantId() },
      order: { name: 'ASC' },
    });
  }

  /** Domains of a customer at the operator's provider, or in the customer's own accounts. */
  async countByOwner(ownerUserId: string, hosting: 'operator' | 'account' = 'operator'): Promise<number> {
    return await this.repository.count({
      where: {
        ownerUserId,
        kind: 'customer',
        customerDnsAccountId: hosting === 'account' ? Not(IsNull()) : IsNull(),
        tenantId: getRequiredTenantId(),
      },
    });
  }

  /** Customer zones to compare with the provider: not active ones every time, active ones when last checked before. */
  async findDueForCheck(params: { pendingBefore: Date; activeBefore: Date; limit: number }): Promise<DnsZoneEntity[]> {
    return await this.repository
      .createQueryBuilder('zone')
      .where('zone.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere("zone.kind = 'customer'")
      .andWhere(
        `(zone.last_checked_at IS NULL OR (zone.status <> 'active' AND zone.last_checked_at < :pendingBefore)
          OR zone.last_checked_at < :activeBefore)`,
        { pendingBefore: params.pendingBefore, activeBefore: params.activeBefore },
      )
      .orderBy('zone.last_checked_at', 'ASC', 'NULLS FIRST')
      .take(params.limit)
      .getMany();
  }

  /**
   * Domains of customers that were never delegated and belong to no service, where the next step is due: the
   * announcement (added before `announceBefore`) or the removal (added before `removeBefore`, announced before
   * `warnedBefore`). Domains that are only waiting are left out, they would hold up the others.
   */
  async findUnusedNeverActivated(params: {
    announceBefore: Date;
    removeBefore: Date;
    warnedBefore: Date;
    limit: number;
  }): Promise<DnsZoneEntity[]> {
    return await this.repository
      .createQueryBuilder('zone')
      .where('zone.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere("zone.kind = 'customer'")
      .andWhere("zone.created_by = 'customer'")
      .andWhere('(zone.created_at_provider = true OR zone.customer_dns_account_id IS NOT NULL)')
      .andWhere('zone.activated_at IS NULL')
      .andWhere("zone.status <> 'active'")
      .andWhere(
        `((zone.expiry_warned_at IS NULL AND zone.created_at < :announceBefore)
          OR (zone.expiry_warned_at <= :warnedBefore AND zone.created_at <= :removeBefore))`,
        {
          announceBefore: params.announceBefore,
          removeBefore: params.removeBefore,
          warnedBefore: params.warnedBefore,
        },
      )
      .andWhere('NOT EXISTS (SELECT 1 FROM billing_dns_zone_grants g WHERE g.zone_id = zone.id)')
      .orderBy('zone.last_checked_at', 'ASC', 'NULLS FIRST')
      .addOrderBy('zone.created_at', 'ASC')
      .take(params.limit)
      .getMany();
  }

  /** First activation; true only for the caller that recorded it (announced once). */
  async markActivated(id: string, activatedAt: Date): Promise<boolean> {
    const result = await this.repository.update(
      { id, activatedAt: IsNull(), tenantId: getRequiredTenantId() },
      { activatedAt },
    );

    return (result.affected ?? 0) > 0;
  }

  /**
   * What the provider reported. Only these columns are written, and only while the zone still exists with the same
   * reference: it may have been removed or changed during the (slow) request. False when it was.
   */
  async saveProviderState(
    zone: Pick<DnsZoneEntity, 'id' | 'providerZoneRef'>,
    state: Pick<DnsZoneEntity, 'status' | 'nameservers'>,
    checkedAt: Date,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id: zone.id, providerZoneRef: zone.providerZoneRef, tenantId: getRequiredTenantId() },
      { status: state.status, nameservers: state.nameservers, lastVerifiedAt: checkedAt, lastCheckedAt: checkedAt },
    );

    return (result.affected ?? 0) > 0;
  }

  async markChecked(id: string, lastCheckedAt: Date): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { lastCheckedAt });
  }

  async setExpiryWarnedAt(id: string, expiryWarnedAt: Date | null): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { expiryWarnedAt });
  }

  async countAll(): Promise<number> {
    return await this.repository.count({ where: { tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<DnsZoneEntity>): Promise<DnsZoneEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(zone: DnsZoneEntity): Promise<DnsZoneEntity> {
    if (zone.tenantId !== getRequiredTenantId()) {
      throw new NotFoundException(`DNS zone ${zone.id} not found`);
    }

    return await this.repository.save(zone);
  }

  /** Clears the service hostname flag on every other zone of the tenant (one hostname zone per tenant). */
  async clearServiceHostnameFlag(exceptId?: string): Promise<void> {
    await this.repository.update(
      {
        tenantId: getRequiredTenantId(),
        isServiceHostnameZone: true,
        ...(exceptId ? { id: Not(exceptId) } : {}),
      },
      { isServiceHostnameZone: false },
    );
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
