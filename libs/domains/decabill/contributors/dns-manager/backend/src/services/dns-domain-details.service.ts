import {
  CUSTOMER_DNS_ACCOUNTS,
  CustomerCloudAccountMode,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { DNS_MANAGER_MODULE_KEY } from '../constants/dns-manager.constants';
import type {
  DnsAccountSummaries,
  DnsAssignableServiceView,
  DnsDomainDetailView,
  DnsDomainView,
  DnsServicesBySubscription,
} from '../types/dns-domains.types';
import type { DnsRecordScope } from '../types/dns-records.types';
import { isHostingAllowed } from '../utils/dns-hosting.utils';

/** What the pages of customers and admins need around a domain: services, accounts and the provider. */
@Injectable()
export class DnsDomainDetailsService {
  constructor(
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
  ) {}

  async servicesOf(grants: readonly DnsZoneGrantRecord[]): Promise<DnsServicesBySubscription> {
    const result = new Map<string, ServiceRecord[]>();
    const subscriptionIds = [...new Set(grants.map((grant) => grant.subscriptionId))];

    for (const item of await this.services.findBySubscriptionIds(subscriptionIds)) {
      result.set(item.subscriptionId, [...(result.get(item.subscriptionId) ?? []), item]);
    }

    return result;
  }

  async accountsOf(zones: readonly DnsZoneRecord[]): Promise<DnsAccountSummaries> {
    return await this.accounts.summaries(zones.map((zone) => zone.customerDnsAccountId ?? null));
  }

  withDetails(view: DnsDomainView, zone: DnsZoneRecord, recordQuota: number): DnsDomainDetailView {
    const capabilities = this.hosting.requireProviderOrNull(zone.providerType)?.getCapabilities();

    return {
      ...view,
      capabilities: {
        recordTypes: [...(capabilities?.recordTypes ?? [])],
        proxied: capabilities?.proxied === true,
      },
      recordQuota,
    };
  }

  /** The records of a whole domain without a service. The caller has checked the access. */
  async scopeOf(zone: DnsZoneRecord, options: { recordQuota: number; asAdmin: boolean }): Promise<DnsRecordScope> {
    return {
      zone,
      scope: 'zone',
      root: zone.name,
      provider: await this.hosting.providerForZone(zone),
      subscriptionId: null,
      grantId: null,
      ...options,
    };
  }

  /** Services of the customer with the add-on that do not have the domain yet and may have it. */
  async listAssignableServices(zone: DnsZoneRecord, userId: string): Promise<DnsAssignableServiceView[]> {
    const taken = new Set((await this.grants.findByZoneId(zone.id)).map((grant) => grant.subscriptionId));
    const items = await this.services.findLiveProvisionedWithActiveModule(userId, DNS_MANAGER_MODULE_KEY);
    const modes = await this.accounts.modesOfPlans(
      items.flatMap((item) => (item.subscription?.planId ? [item.subscription.planId] : [])),
    );
    const result: DnsAssignableServiceView[] = [];

    for (const item of items) {
      // One assignment per service (subscription).
      if (taken.has(item.subscriptionId)) continue;

      const mode = modes.get(item.subscription?.planId ?? '') ?? CustomerCloudAccountMode.PROHIBITED;

      if (!isHostingAllowed(zone, mode)) continue;

      taken.add(item.subscriptionId);
      result.push({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        name: item.displayName?.trim() || item.hostname?.trim() || item.subscription?.number || item.id,
        subscriptionNumber: item.subscription?.number ?? null,
        suspended: !!item.suspendedAt,
      });
    }

    return result;
  }
}
