import {
  CUSTOMER_DNS_ACCOUNTS,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONE_OFFERS,
  DNS_ZONES,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneOffersApi,
  type DnsZonesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import type { DnsManagerActor, DnsManagerOverview } from '../types/dns-manager.types';
import type { DnsRecordInput, DnsRecordView } from '../types/dns-records.types';
import { toGrantView } from '../utils/dns-grant-view.utils';
import { isHostingAllowed } from '../utils/dns-hosting.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsRecordsService } from './dns-records.service';

/**
 * The DNS tab of a service: its grants with everything that can be added, and the records inside one grant. Every
 * record operation is confined to the root of the grant.
 */
@Injectable()
export class DnsManagerService {
  constructor(
    private readonly access: DnsAccessService,
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_OFFERS) private readonly offers: DnsZoneOffersApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
    private readonly records: DnsRecordsService,
  ) {}

  async getOverview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, actor);
    const grants = await this.grants.findBySubscriptionId(subscriptionId);
    const subdomainCount = grants.filter((grant) => grant.scope === 'subdomain').length;
    const wholeDomains = grants.filter((grant) => grant.scope === 'zone');
    const offers = await this.offers.findByPlanId(ctx.subscription.planId);
    const assigned = new Set(wholeDomains.map((grant) => grant.zoneId));
    const domains = await this.zones.findByOwner(ctx.subscription.userId);
    const dnsAccountMode = await this.accounts.modeOfPlan(ctx.subscription.planId);

    return {
      grants: await Promise.all(
        grants
          .filter((grant) => grant.zone)
          .map(async (grant) =>
            toGrantView(
              grant,
              this.hosting,
              ctx.asAdmin,
              !ctx.asAdmin && (await this.access.isLockedByOtherService(grant)),
            ),
          ),
      ),
      offers: offers.flatMap((offer) =>
        offer.zone && offer.zone.kind === 'platform' && offer.zone.allowCustomerSubdomains
          ? [
              {
                zoneId: offer.zoneId,
                zoneName: offer.zone.name,
                labelMode: offer.labelMode,
                canClaim: subdomainCount < ctx.limits.subdomainLimit || ctx.asAdmin,
              },
            ]
          : [],
      ),
      limits: { ...ctx.limits, subdomainCount, customerZoneCount: wholeDomains.length },
      dnsAccountMode,
      availableDomains: domains
        .filter((zone) => !assigned.has(zone.id) && isHostingAllowed(zone, dnsAccountMode))
        .map((zone) => ({ id: zone.id, name: zone.name })),
      capabilities: this.capabilitiesOf(grants),
      isAdminView: ctx.asAdmin,
    };
  }

  async listRecords(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView[]> {
    const ctx = await this.access.resolveGrant(subscriptionId, itemId, grantId, actor, 'read');

    return await this.records.list(ctx.records);
  }

  async createRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    input: DnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const ctx = await this.access.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    return await this.records.create(ctx.records, input);
  }

  async updateRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    input: DnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const ctx = await this.access.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    return await this.records.update(ctx.records, recordId, input);
  }

  async deleteRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    actor: DnsManagerActor,
  ): Promise<void> {
    const ctx = await this.access.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    await this.records.delete(ctx.records, recordId);
  }

  /** What at least one of the providers can do. */
  private capabilitiesOf(grants: readonly DnsZoneGrantRecord[]): DnsManagerOverview['capabilities'] {
    const recordTypes = new Set<string>();
    let proxied = false;

    for (const grant of grants) {
      const provider = grant.zone ? this.hosting.requireProviderOrNull(grant.zone.providerType) : null;

      provider?.getCapabilities().recordTypes.forEach((type) => recordTypes.add(type));
      proxied = proxied || provider?.getCapabilities().proxied === true;
    }

    return { recordTypes: [...recordTypes], proxied };
  }
}
