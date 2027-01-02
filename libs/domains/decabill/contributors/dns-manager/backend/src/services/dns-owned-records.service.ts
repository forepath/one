import type { DnsRecordOwner, OwnedDnsRecordInput } from '@decabill/dns-manager-api';
import {
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  type DnsProviderRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  toDnsHttpException,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import { DNS_MANAGER_MODULE_KEY } from '../constants/dns-manager.constants';
import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';
import type { DnsManagerActor } from '../types/dns-manager.types';
import type { DnsRecordView } from '../types/dns-records.types';

import { DnsAccessService } from './dns-access.service';
import { DnsEventsService } from './dns-events.service';
import { DnsRecordCleanupService } from './dns-record-cleanup.service';
import { DnsRecordsService } from './dns-records.service';

const OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Records that other add-ons create in the domains of a service. Nobody else can change them here. */
@Injectable()
export class DnsOwnedRecordsService {
  private readonly logger = new Logger(DnsOwnedRecordsService.name);

  constructor(
    private readonly access: DnsAccessService,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    private readonly records: DnsRecordsService,
    private readonly ownedRecords: DnsOwnedRecordsRepository,
    private readonly cleanup: DnsRecordCleanupService,
    private readonly events: DnsEventsService,
  ) {}

  /**
   * Creates (or keeps) an A / AAAA / CNAME record another add-on manages in a grant of the service. The actor is the
   * customer (or an admin) the owner acts for: customers need a writable grant, like in the DNS Manager itself. An
   * existing record of the same name and type is reused only when it already belongs to the same owner; foreign
   * records are never taken over. Idempotent per (grant, name, type).
   */
  async ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: OwnedDnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const checkedOwner = this.assertOwner(owner);
    const ctx = await this.access.resolveGrant(subscriptionId, itemId, input.grantId, actor, 'write');
    const normalized = this.records.normalize(ctx.records, {
      type: input.type,
      name: input.name,
      content: input.content,
      ttl: input.ttl,
      proxied: false,
    });
    const existing = (await this.records.readAll(ctx.records)).filter(
      (record) =>
        record.name === normalized.name &&
        (record.type === normalized.type || record.type === 'CNAME' || normalized.type === 'CNAME'),
    );
    const ownedRows = await this.ownedRecords.listByZone(ctx.zone.id);

    for (const record of existing) {
      const row = ownedRows.find((candidate) => candidate.recordId === record.id);

      if (!row || row.ownerModule !== checkedOwner.module || row.ownerRef !== checkedOwner.ref) {
        throw new ConflictException(`A ${record.type} record named ${record.name} already exists`);
      }

      if (record.type === normalized.type) {
        if (record.content === normalized.content) {
          return this.records.toView(record, ctx.records, row);
        }

        let updated: DnsProviderRecord;

        try {
          updated = await ctx.provider.updateRecord(ctx.zone.providerZoneRef, record.id, normalized);
        } catch (error) {
          throw toDnsHttpException(error);
        }

        this.records.publish('dns_zone.record.updated', ctx.records, updated);

        return this.records.toView(updated, ctx.records, row);
      }
    }

    await this.records.assertQuota(ctx.records);
    let created: DnsProviderRecord;

    try {
      created = await ctx.provider.createRecord(ctx.zone.providerZoneRef, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    const row = await this.ownedRecords.create({
      subscriptionId,
      itemId,
      grantId: ctx.grant.id,
      recordId: created.id,
      recordType: created.type,
      name: created.name,
      ownerModule: checkedOwner.module,
      ownerRef: checkedOwner.ref,
    });

    this.records.publish('dns_zone.record.created', ctx.records, created);

    return this.records.toView(created, ctx.records, row);
  }

  /**
   * Removes the records of one owner (all of its references, or one) at the provider and their rows. Best effort per
   * record: records already gone at the provider (or grants already released) only lose their rows.
   */
  async removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number> {
    const rows = await this.ownedRecords.listOwned(subscriptionId, owner.module, owner.ref);
    let removed = 0;

    for (const row of rows) {
      try {
        await this.deleteAtProvider(subscriptionId, row);
        await this.ownedRecords.delete(row.id);
        removed += 1;
      } catch (error) {
        this.logger.warn(`Removing owned DNS record ${row.name} failed: ${(error as Error).message}`);
      }
    }

    return removed;
  }

  /** Owned record rows of a subscription (one owner). */
  async listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.ownedRecords.listOwned(subscriptionId, ownerModule);
  }

  /**
   * The owner's service ends: forgets its records. Subdomains are emptied with their grant; in domains of customers,
   * which stay, the records are deleted here so that nothing keeps pointing to the released server address.
   */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    const rows = await this.ownedRecords.listOwnedByItem(itemId, ownerModule);

    await this.cleanup.purgeOwnedRecords(rows.filter((row) => row.grant?.scope === 'zone'));
    await this.ownedRecords.deleteOwnedByItem(itemId, ownerModule);
  }

  private async deleteAtProvider(subscriptionId: string, row: DnsOwnedRecordEntity): Promise<void> {
    const grant = await this.grants.findByIdAndSubscriptionId(row.grantId, subscriptionId);

    if (!grant?.zone) return;

    const provider = await this.hosting.providerForZone(grant.zone);
    const record = await provider.getRecord(grant.zone.providerZoneRef, row.recordId);

    if (!record) return;

    await provider.deleteRecord(grant.zone.providerZoneRef, record.id);
    this.events.publishRecord('dns_zone.record.deleted', {
      subscriptionId,
      grantId: grant.id,
      zoneId: grant.zone.id,
      recordId: record.id,
      recordType: record.type,
      name: record.name,
      actor: 'admin',
    });
  }

  private assertOwner(owner: DnsRecordOwner): DnsRecordOwner {
    if (
      !OWNER_MODULE_PATTERN.test(owner?.module ?? '') ||
      owner.module === DNS_MANAGER_MODULE_KEY ||
      !OWNER_REF_PATTERN.test(owner?.ref ?? '')
    ) {
      throw new BadRequestException('Invalid DNS record owner');
    }

    return owner;
  }
}
