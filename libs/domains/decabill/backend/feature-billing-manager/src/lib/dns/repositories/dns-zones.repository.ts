import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import { getRequiredTenantId } from '../../utils/tenant-query.utils';
import type { DnsZoneKind } from '../constants/dns.constants';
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
