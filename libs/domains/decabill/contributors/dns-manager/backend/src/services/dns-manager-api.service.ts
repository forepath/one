import type { DnsDomainZoneInput, DnsManagerApi, DnsRecordOwner, OwnedDnsRecordInput } from '@decabill/dns-manager-api';
import {
  CUSTOMER_DNS_ACCOUNTS,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONES,
  type DnsZoneDnssec,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  type DnsZonesApi,
  toDnsHttpException,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';

import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import type { DnsManagerActor, DnsManagerOverview } from '../types/dns-manager.types';

import { DnsAccessService } from './dns-access.service';
import { DnsAssignmentsService } from './dns-assignments.service';
import { DnsManagerService } from './dns-manager.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';
import { DnsOwnedRecordsService } from './dns-owned-records.service';

/** What other add-ons use. Access is checked for the person they work for, like in the DNS add-on itself. */
@Injectable()
export class DnsManagerApiService implements DnsManagerApi {
  constructor(
    private readonly dnsManager: DnsManagerService,
    private readonly access: DnsAccessService,
    private readonly assignments: DnsAssignmentsService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly ownedRecords: DnsOwnedRecordsService,
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
  ) {}

  async overview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    return await this.dnsManager.getOverview(subscriptionId, itemId, actor);
  }

  async ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: OwnedDnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<void> {
    await this.ownedRecords.ensureOwnedRecord(subscriptionId, itemId, owner, input, actor);
  }

  async removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number> {
    return await this.ownedRecords.removeOwnedRecords(subscriptionId, owner);
  }

  async listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.ownedRecords.listOwnedRecords(subscriptionId, ownerModule);
  }

  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.ownedRecords.deleteOwnedRows(itemId, ownerModule);
  }

  async assertDnsAccount(userId: string, planId: string, dnsAccountId: string | null): Promise<void> {
    const mode = await this.accounts.modeOfPlan(planId);

    if (dnsAccountId ? mode === 'prohibited' : mode === 'required') {
      throw new BadRequestException(
        dnsAccountId ? 'This plan does not allow an own DNS account' : 'This plan requires an own DNS account',
      );
    }

    if (dnsAccountId) await this.accounts.requireUsable(userId, dnsAccountId);
  }

  async ensureDomainZone(input: DnsDomainZoneInput): Promise<DnsZoneRecord> {
    const existing = await this.zones.findByName(input.name);

    if (existing && (existing.kind !== 'customer' || existing.ownerUserId !== input.userId)) {
      throw new ConflictException('This domain is already managed');
    }

    const zone =
      existing ??
      (await this.ownDomains.create(input.userId, input.name, {
        asAdmin: true,
        createdBy: 'customer',
        adoptExisting: input.adoptExisting,
        ...(input.dnsAccountId ? { account: await this.accounts.requireUsable(input.userId, input.dnsAccountId) } : {}),
      }));

    if (!(await this.grants.existsByZoneAndSubscription(zone.id, input.subscriptionId))) {
      const ctx = await this.access.assertAccess(input.subscriptionId, input.itemId, { asAdmin: true });

      await this.assignments.assignDomain(ctx, zone, { access: 'write', origin: 'admin' });
    }

    return zone;
  }

  async findOwnZone(userId: string, zoneId: string): Promise<DnsZoneRecord | null> {
    const zone = await this.zones.findById(zoneId);

    return zone && zone.ownerUserId === userId ? zone : null;
  }

  async supportsDnssec(zone: DnsZoneRecord): Promise<boolean> {
    const provider = await this.hosting.providerForZone(zone);

    return !!provider.getDnssec && !!provider.setDnssec;
  }

  async dnssec(zone: DnsZoneRecord, enabled: boolean): Promise<DnsZoneDnssec> {
    const provider = await this.hosting.providerForZone(zone);

    if (!provider.getDnssec || !provider.setDnssec) {
      throw new BadRequestException(`${provider.getDisplayName()} does not support DNSSEC`);
    }

    try {
      return await provider.setDnssec(zone.providerZoneRef, enabled);
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }
}
