import {
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONES,
  type DnsGrantAccess,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  type DnsZonesApi,
  USERS,
  type UsersApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';
import type {
  DnsAdminSubdomainView,
  DnsAdminZoneView,
  DnsAssignableServiceView,
  DnsDomainView,
  DnsServicesBySubscription,
} from '../types/dns-domains.types';
import type { DnsRecordInput, DnsRecordScope, DnsRecordView } from '../types/dns-records.types';
import { baseDomainView, removalAtOf, serviceView } from '../utils/dns-domain-views.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsAssignmentsService } from './dns-assignments.service';
import { DnsDomainDetailsService } from './dns-domain-details.service';
import { DnsRecordsService } from './dns-records.service';

/** Zones in the administration: who uses them, and the records and services of customers' domains. */
@Injectable()
export class AdminDnsDomainsService {
  constructor(
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(USERS) private readonly users: UsersApi,
    private readonly access: DnsAccessService,
    private readonly assignments: DnsAssignmentsService,
    private readonly details: DnsDomainDetailsService,
    private readonly records: DnsRecordsService,
    @Inject(DNS_MANAGER_SETTINGS.token) private readonly settings: SettingsOf<typeof DNS_MANAGER_SETTINGS>,
  ) {}

  /** Admin area: shown once the tenant has a zone. */
  async hasZones(): Promise<boolean> {
    return (await this.zones.findAll()).length > 0;
  }

  /** A zone with its customer, services and the subdomains in use. */
  async get(zoneId: string): Promise<DnsAdminZoneView> {
    const zone = await this.zones.findByIdOrThrow(zoneId);
    const grants = await this.grants.findByZoneIdWithSubscription(zone.id);
    const services = await this.details.servicesOf(grants);
    const emails = await this.emailsOf([
      ...grants.map((grant) => grant.subscription?.userId ?? null),
      zone.ownerUserId,
    ]);
    const isCustomerZone = zone.kind === 'customer';
    const view: DnsDomainView = {
      ...baseDomainView(zone, await this.details.accountsOf([zone])),
      services: grants
        .filter((grant) => grant.scope === 'zone')
        .map((grant) => serviceView(grant, services, { removable: true })),
      writable: isCustomerZone,
      readOnlyReason: null,
      assignable: isCustomerZone,
      deletable: grants.length === 0,
      removalAt: removalAtOf(zone, grants, this.settings.pendingDomainDays),
    };

    return {
      ...this.details.withDetails(view, zone, 0),
      kind: zone.kind,
      ownerUserId: zone.ownerUserId,
      ownerEmail: zone.ownerUserId ? (emails.get(zone.ownerUserId) ?? null) : null,
      providerName: this.hosting.requireProviderOrNull(zone.providerType)?.getDisplayName() ?? zone.providerType,
      description: zone.description ?? null,
      isServiceHostnameZone: zone.isServiceHostnameZone,
      allowCustomerSubdomains: zone.allowCustomerSubdomains,
      subdomains: grants
        .filter((grant) => grant.scope === 'subdomain')
        .map((grant) => this.toSubdomainView(grant, zone, services, emails))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async listRecords(zoneId: string): Promise<DnsRecordView[]> {
    return await this.records.list(await this.scopeOf(zoneId));
  }

  async createRecord(zoneId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.create(await this.scopeOf(zoneId), input);
  }

  async updateRecord(zoneId: string, recordId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.update(await this.scopeOf(zoneId), recordId, input);
  }

  async deleteRecord(zoneId: string, recordId: string): Promise<void> {
    await this.records.delete(await this.scopeOf(zoneId), recordId);
  }

  /** Services of the domain's customer; without a customer (owner or first service) there is nothing to choose from. */
  async listAssignableServices(zoneId: string): Promise<DnsAssignableServiceView[]> {
    const zone = await this.requireCustomerZone(zoneId);
    const grants = await this.grants.findByZoneIdWithSubscription(zone.id);
    const userId = zone.ownerUserId ?? grants.find((grant) => grant.subscription)?.subscription?.userId;

    return userId ? await this.details.listAssignableServices(zone, userId) : [];
  }

  async assign(
    zoneId: string,
    target: { subscriptionId: string; itemId: string; access?: DnsGrantAccess },
  ): Promise<DnsAdminZoneView> {
    const zone = await this.requireCustomerZone(zoneId);
    const ctx = await this.access.assertAccess(target.subscriptionId, target.itemId, { asAdmin: true });

    await this.assignments.assignDomain(ctx, zone, {
      access: target.access ?? ctx.limits.defaultAccess,
      origin: 'admin',
    });

    return await this.get(zoneId);
  }

  async unassign(zoneId: string, grantId: string): Promise<void> {
    const grant = await this.grants.findByIdAndZoneId(grantId, zoneId);

    if (!grant || grant.scope !== 'zone') {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    await this.assignments.unassignDomain(grant, { asAdmin: true });
  }

  private toSubdomainView(
    grant: DnsZoneGrantRecord,
    zone: DnsZoneRecord,
    services: DnsServicesBySubscription,
    emails: ReadonlyMap<string, string>,
  ): DnsAdminSubdomainView {
    const service = serviceView(grant, services, { removable: false });

    return {
      grantId: grant.id,
      name: `${grant.label}.${zone.name}`,
      label: grant.label,
      origin: grant.origin,
      access: grant.access,
      subscriptionId: grant.subscriptionId,
      itemId: service.itemId,
      serviceName: service.name,
      customerEmail: emails.get(grant.subscription?.userId ?? '') ?? null,
      createdAt: new Date(grant.createdAt).toISOString(),
    };
  }

  private async requireCustomerZone(zoneId: string): Promise<DnsZoneRecord> {
    const zone = await this.zones.findByIdOrThrow(zoneId);

    if (zone.kind !== 'customer') {
      // Records of platform zones include the host names of all services: they are changed at the provider only.
      throw new BadRequestException('Only domains of customers can be managed here');
    }

    return zone;
  }

  private async scopeOf(zoneId: string): Promise<DnsRecordScope> {
    return await this.details.scopeOf(await this.requireCustomerZone(zoneId), { recordQuota: 0, asAdmin: true });
  }

  private async emailsOf(userIds: Array<string | null>): Promise<Map<string, string>> {
    const result = new Map<string, string>();

    for (const id of new Set(userIds.filter((userId): userId is string => !!userId))) {
      const user = await this.users.findByIdForTenant(id);

      if (user?.email) result.set(id, user.email);
    }

    return result;
  }
}
