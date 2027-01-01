import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import type { DnsZoneDnssec } from '../../../dns/providers/dns-provider.interface';
import { DnsZoneGrantsRepository } from '../../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { CustomerDnsAccountsService } from '../../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import { toDnsHttpException } from '../../../dns/utils/dns-errors.utils';
import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';

import {
  DnsManagerService,
  type DnsManagerActor,
  type DnsManagerOverview,
  type DnsRecordOwner,
  type DnsRecordView,
} from './dns-manager.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';

/**
 * Internal API for add-ons that publish hostnames through the DNS Manager (e.g. the Application Store). Records
 * created here carry the caller as owner: the DNS Manager lists them read-only and refuses changes to them. Access is
 * checked for the actor the owner acts for (customer: writable grant, quota; admin: always), like in the DNS Manager.
 */
@Injectable()
export class DnsManagerModuleApi {
  constructor(
    private readonly dnsManager: DnsManagerService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly zones: DnsZonesService,
    private readonly zonesRepository: DnsZonesRepository,
    private readonly grants: DnsZoneGrantsRepository,
    private readonly accounts: CustomerDnsAccountsService,
  ) {}

  async isEnabled(subscriptionId: string): Promise<boolean> {
    return await this.dnsManager.isEnabled(subscriptionId);
  }

  /** Grants and offers of the service as the actor sees them (for hostname pickers). */
  async overview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    return await this.dnsManager.getOverview(subscriptionId, itemId, actor);
  }

  /** Refuses (4xx) a DNS account that is not the customer's, not usable or not allowed by the plan. */
  async assertDnsAccount(userId: string, planId: string, dnsAccountId: string | null): Promise<void> {
    const mode = await this.accounts.modeOfPlan(planId);

    if (dnsAccountId ? mode === 'prohibited' : mode === 'required') {
      throw new BadRequestException(
        dnsAccountId ? 'This plan does not allow an own DNS account' : 'This plan requires an own DNS account',
      );
    }

    if (dnsAccountId) await this.accounts.requireUsable(userId, dnsAccountId);
  }

  /**
   * The zone of a registered domain, assigned to its service: the customer's existing one, else a new one. A zone of
   * somebody else is never taken over (409).
   */
  async ensureDomainZone(input: {
    userId: string;
    subscriptionId: string;
    itemId: string;
    name: string;
    dnsAccountId: string | null;
    adoptExisting: boolean;
  }): Promise<DnsZoneEntity> {
    const existing = await this.zonesRepository.findByName(input.name);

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
      const ctx = await this.dnsManager.assertAccess(input.subscriptionId, input.itemId, { asAdmin: true });

      await this.dnsManager.assignDomain(ctx, zone, { access: 'write', origin: 'admin' });
    }

    return zone;
  }

  /** The current state of a zone of the customer; null when it is gone. */
  async findOwnZone(userId: string, zoneId: string): Promise<DnsZoneEntity | null> {
    const [zone] = await this.zonesRepository.findByIds([zoneId]);

    return zone && zone.ownerUserId === userId ? zone : null;
  }

  async refreshZone(zone: DnsZoneEntity): Promise<DnsZoneEntity> {
    return await this.zones.refreshFromProvider(zone, { quiet: true });
  }

  /** Whether the DNS provider of the zone can sign it. */
  async supportsDnssec(zone: DnsZoneEntity): Promise<boolean> {
    const provider = await this.zones.providerForZone(zone);

    return !!provider.getDnssec && !!provider.setDnssec;
  }

  /** Switches signing of the zone (or only reads it without `enabled`). */
  async dnssec(zone: DnsZoneEntity, enabled?: boolean): Promise<DnsZoneDnssec> {
    const provider = await this.zones.providerForZone(zone);

    if (!provider.getDnssec || !provider.setDnssec) {
      throw new BadRequestException(`${provider.getDisplayName()} does not support DNSSEC`);
    }

    try {
      return enabled === undefined
        ? await provider.getDnssec(zone.providerZoneRef)
        : await provider.setDnssec(zone.providerZoneRef, enabled);
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  async ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: { grantId: string; type: 'A' | 'AAAA' | 'CNAME'; name: string; content: string; ttl?: number },
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    return await this.dnsManager.ensureOwnedRecord(subscriptionId, itemId, owner, input, actor);
  }

  async removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number> {
    return await this.dnsManager.removeOwnedRecords(subscriptionId, owner);
  }

  async listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.dnsManager.listOwnedRecords(subscriptionId, ownerModule);
  }

  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    await this.dnsManager.deleteOwnedRows(itemId, ownerModule);
  }
}

export type { DnsRecordOwner, DnsRecordView } from './dns-manager.service';
