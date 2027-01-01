import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';

/** Records other add-ons manage (tenant-filtered). */
@Injectable()
export class DnsOwnedRecordsRepository {
  constructor(
    @InjectRepository(DnsOwnedRecordEntity)
    private readonly repository: Repository<DnsOwnedRecordEntity>,
  ) {}

  /**
   * Owned records of a zone, whichever grant created them: several grants (of one or more subscriptions) can cover
   * the same records, and ownership must hold through every one of them.
   */
  async findByZone(zoneId: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.repository
      .createQueryBuilder('owned')
      .innerJoin('owned.grant', 'zoneGrant')
      .where('zoneGrant.zone_id = :zoneId', { zoneId })
      .andWhere('owned.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getMany();
  }

  async findByZoneAndRecord(zoneId: string, recordId: string): Promise<DnsOwnedRecordEntity | null> {
    return await this.repository
      .createQueryBuilder('owned')
      .innerJoin('owned.grant', 'zoneGrant')
      .where('zoneGrant.zone_id = :zoneId', { zoneId })
      .andWhere('owned.record_id = :recordId', { recordId })
      .andWhere('owned.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();
  }

  async findOwned(subscriptionId: string, ownerModule: string, ownerRef?: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.repository.find({
      where: {
        subscriptionId,
        ownerModule,
        ...(ownerRef !== undefined ? { ownerRef } : {}),
        tenantId: getRequiredTenantId(),
      },
      order: { createdAt: 'ASC' },
    });
  }

  /** Records created through one grant, with the grant and its zone. */
  async findByGrant(grantId: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.repository.find({
      where: { grantId, tenantId: getRequiredTenantId() },
      relations: { grant: { zone: true } },
      order: { createdAt: 'ASC' },
    });
  }

  async findOwnedByItem(itemId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.repository.find({
      where: { itemId, ownerModule, tenantId: getRequiredTenantId() },
      relations: { grant: { zone: true } },
    });
  }

  async create(
    data: Pick<
      DnsOwnedRecordEntity,
      'subscriptionId' | 'itemId' | 'grantId' | 'recordId' | 'recordType' | 'name' | 'ownerModule' | 'ownerRef'
    >,
  ): Promise<DnsOwnedRecordEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  async deleteOwnedByItem(itemId: string, ownerModule: string): Promise<void> {
    await this.repository.delete({ itemId, ownerModule, tenantId: getRequiredTenantId() });
  }
}
