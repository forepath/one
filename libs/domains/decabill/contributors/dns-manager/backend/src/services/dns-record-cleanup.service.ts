import {
  DNS_ZONE_HOSTING,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  isWithinRoot,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsRecordCleanupsRepository } from '../repositories/dns-record-cleanups.repository';

/** Removes records at the provider when a subdomain or a service ends. */
@Injectable()
export class DnsRecordCleanupService {
  private readonly logger = new Logger(DnsRecordCleanupService.name);

  constructor(
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    private readonly recordCleanups: DnsRecordCleanupsRepository,
  ) {}

  /** Everything at and below the name of a subdomain. */
  async purgeSubdomainRecords(zone: DnsZoneRecord, root: string): Promise<void> {
    const provider = this.hosting.requireProviderOrNull(zone.providerType);

    if (!provider?.isConfigured()) {
      this.logger.warn(`Cannot purge records under ${root}: DNS provider ${zone.providerType} is not configured`);

      return;
    }

    try {
      const records = await provider.listRecords(zone.providerZoneRef, { withinName: root });

      for (const record of records.filter((entry) => isWithinRoot(entry.name, root))) {
        await provider.deleteRecord(zone.providerZoneRef, record.id);
      }
    } catch (error) {
      this.logger.warn(`Purging records under ${root} failed: ${(error as Error).message}`);
    }
  }

  /**
   * Records other add-ons created in a customer's domain (rows with their grant and zone). Never blocks the end of a
   * service: what cannot be removed now (e.g. rejected credentials) is tried again by the background check.
   */
  async purgeOwnedRecords(rows: DnsOwnedRecordEntity[]): Promise<void> {
    for (const row of rows) {
      const zone = row.grant?.zone;

      if (!zone) continue;

      try {
        await this.deleteUnchangedRecord(zone, row);
      } catch (error) {
        this.logger.warn(`Deleting the record ${row.name} failed: ${(error as Error).message}`);
        await this.recordCleanups.add(zone.id, row);
      }
    }
  }

  /** Only the record that was created: never one that has been given another name or type meanwhile. */
  async deleteUnchangedRecord(
    zone: DnsZoneRecord,
    created: Pick<DnsOwnedRecordEntity, 'recordId' | 'recordType' | 'name'>,
  ): Promise<void> {
    const provider = await this.hosting.providerForZone(zone);
    const record = await provider.getRecord(zone.providerZoneRef, created.recordId);

    if (record && record.name === created.name && record.type === created.recordType) {
      await provider.deleteRecord(zone.providerZoneRef, record.id);
    }
  }
}
