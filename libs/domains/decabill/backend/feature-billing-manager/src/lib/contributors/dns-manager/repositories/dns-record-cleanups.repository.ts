import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';

import { DnsRecordCleanupEntity } from '../entities/dns-record-cleanup.entity';

const RETRY_DELAY_MS = 60 * 60_000;

/** Records still to be removed from domains of customers (tenant-filtered). */
@Injectable()
export class DnsRecordCleanupsRepository {
  constructor(
    @InjectRepository(DnsRecordCleanupEntity)
    private readonly repository: Repository<DnsRecordCleanupEntity>,
  ) {}

  /** After the first failed attempt; a record is only noted once. */
  async add(zoneId: string, record: Pick<DnsRecordCleanupEntity, 'recordId' | 'recordType' | 'name'>): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({
        tenantId: getRequiredTenantId(),
        zoneId,
        recordId: record.recordId,
        recordType: record.recordType,
        name: record.name,
        attempts: 1,
        nextAttemptAt: new Date(Date.now() + RETRY_DELAY_MS),
      })
      .orIgnore()
      .execute();
  }

  async findDue(now: Date, limit: number): Promise<DnsRecordCleanupEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), nextAttemptAt: LessThanOrEqual(now) },
      relations: { zone: true },
      order: { nextAttemptAt: 'ASC' },
      take: limit,
    });
  }

  async postpone(entry: DnsRecordCleanupEntity, now: Date): Promise<void> {
    await this.repository.update(
      { id: entry.id, tenantId: getRequiredTenantId() },
      { attempts: entry.attempts + 1, nextAttemptAt: new Date(now.getTime() + RETRY_DELAY_MS) },
    );
  }

  /** The customer changed the record: it is theirs now and stays. */
  async deleteByRecord(zoneId: string, recordId: string): Promise<void> {
    await this.repository.delete({ zoneId, recordId, tenantId: getRequiredTenantId() });
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
