import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import { DomainTldEntity } from '../entities/domain-tld.entity';

@Injectable()
export class DomainTldsRepository {
  constructor(
    @InjectRepository(DomainTldEntity)
    private readonly repository: Repository<DomainTldEntity>,
  ) {}

  async list(providerIds: string[], tld?: string): Promise<DomainTldEntity[]> {
    return providerIds.length > 0
      ? await this.repository.find({
          where: { tenantId: getRequiredTenantId(), providerId: In(providerIds), ...(tld ? { tld } : {}) },
          order: { tld: 'ASC' },
        })
      : [];
  }

  async newest(providerId: string): Promise<Date | null> {
    const row = await this.repository.findOne({
      where: { tenantId: getRequiredTenantId(), providerId },
      order: { updatedAt: 'DESC' },
    });

    return row?.updatedAt ?? null;
  }

  /** Replaces the list of a registrar; TLDs it no longer offers disappear. */
  async replace(providerId: string, rows: Array<Omit<DomainTldEntity, 'id' | 'tenantId'>>): Promise<void> {
    const tenantId = getRequiredTenantId();
    const updatedAt = rows[0]?.updatedAt ?? new Date();

    await this.repository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(DomainTldEntity);

      for (let index = 0; index < rows.length; index += 500) {
        await repository.upsert(rows.slice(index, index + 500).map((row) => ({ ...row, tenantId })) as never, [
          'tenantId',
          'providerId',
          'tld',
        ]);
      }

      await repository.delete({ tenantId, providerId, updatedAt: LessThan(updatedAt) });
    });
  }
}
