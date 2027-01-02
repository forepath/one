import {
  CUSTOMER_DNS_ACCOUNTS,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONES,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  type DnsZonesApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DNS_DOMAIN_ERROR_CODES, MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER } from '../constants/dns-manager.constants';
import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';
import type {
  DnsAssignableServiceView,
  DnsCustomerState,
  DnsDomainDetailView,
  DnsDomainListView,
  DnsDomainReadOnlyReason,
} from '../types/dns-domains.types';
import type { DnsRecordInput, DnsRecordScope, DnsRecordView } from '../types/dns-records.types';
import {
  accountView,
  isDeletableBy,
  ownDomainView,
  readOnlyReasonOf,
  subdomainView,
} from '../utils/dns-domain-views.utils';
import { readOnlyDomain } from '../utils/dns-errors.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsAssignmentsService } from './dns-assignments.service';
import { DnsDomainDetailsService } from './dns-domain-details.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';
import { DnsRecordsService } from './dns-records.service';

/**
 * Domains of a customer across all services: own domains (added, delegated, filled with records and assigned to
 * services in any order) and the subdomains their services hold. Own domains are reached by ownership here, so the
 * restrictions of the services they are assigned to are applied as well: one read-only or suspended service makes the
 * whole domain read-only on this page.
 */
@Injectable()
export class DnsDomainsService {
  constructor(
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
    private readonly access: DnsAccessService,
    private readonly assignments: DnsAssignmentsService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly details: DnsDomainDetailsService,
    private readonly records: DnsRecordsService,
    @Inject(DNS_MANAGER_SETTINGS.token) private readonly settings: SettingsOf<typeof DNS_MANAGER_SETTINGS>,
  ) {}

  /** Shown in the sidebar when there is something to see or to add. */
  async isVisible(userId: string): Promise<boolean> {
    const state = await this.ownDomains.customerState(userId);

    if (state.allowDnsAccounts || (state.available && state.allowCustomerZones)) return true;

    return (await this.zones.findByOwner(userId)).length > 0 || (await this.grants.findByUserId(userId)).length > 0;
  }

  async list(userId: string): Promise<DnsDomainListView> {
    const [zones, grants, state] = await Promise.all([
      this.zones.findByOwner(userId),
      this.grants.findByUserId(userId),
      this.ownDomains.customerState(userId),
    ]);
    const services = await this.details.servicesOf(grants);
    const own = new Map(zones.map((zone) => [zone.id, zone]));

    // Domains an admin assigned to a service without naming the customer as owner.
    for (const grant of grants) {
      if (grant.scope === 'zone' && grant.zone) own.set(grant.zoneId, own.get(grant.zoneId) ?? grant.zone);
    }

    const accounts = await this.details.accountsOf([...own.values()]);
    const context = { userId, state, services, accounts, pendingDays: this.settings.pendingDomainDays };
    const inAccounts = zones.filter((zone) => zone.customerDnsAccountId).length;

    return {
      domains: [
        ...[...own.values()].map((zone) => ownDomainView(zone, this.grantsOf(zone, grants), context)),
        ...grants.flatMap((grant) =>
          grant.scope === 'subdomain' && grant.zone ? [subdomainView(grant, grant.zone, services)] : [],
        ),
      ].sort((a, b) => a.name.localeCompare(b.name)),
      limits: {
        canAdd: state.available && state.allowCustomerZones,
        maxDomains: this.settings.maxDomainsPerCustomer,
        domainCount: zones.length - inAccounts,
        accounts: {
          canAdd: state.allowDnsAccounts,
          maxDomains: MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER,
          domainCount: inAccounts,
        },
      },
    };
  }

  /** An own domain (zone id) or a subdomain of one of the caller's services (grant id). */
  async get(userId: string, id: string): Promise<DnsDomainDetailView> {
    const grants = await this.grants.findByUserId(userId);
    const [services, state] = await Promise.all([
      this.details.servicesOf(grants),
      this.ownDomains.customerState(userId),
    ]);
    const subdomain = grants.find((grant) => grant.id === id && grant.scope === 'subdomain');

    if (subdomain?.zone) {
      const view = subdomainView(subdomain, subdomain.zone, services);

      return this.details.withDetails(view, subdomain.zone, state.recordQuota);
    }

    const zone = await this.requireDomain(userId, id, grants);
    const view = ownDomainView(zone, this.grantsOf(zone, grants), {
      userId,
      state,
      services,
      accounts: await this.details.accountsOf([zone]),
      pendingDays: this.settings.pendingDomainDays,
    });

    return this.details.withDetails(view, zone, zone.customerDnsAccountId ? 0 : state.recordQuota);
  }

  async create(userId: string, name: string, dnsAccountId?: string | null): Promise<DnsDomainDetailView> {
    await this.ownDomains.assertMayAdd(userId, dnsAccountId ? 'account' : 'operator');
    const account = dnsAccountId ? await this.accounts.requireUsable(userId, dnsAccountId) : undefined;
    const zone = await this.ownDomains.create(userId, name, { asAdmin: false, account });

    return await this.get(userId, zone.id);
  }

  async verify(userId: string, zoneId: string): Promise<DnsDomainDetailView> {
    await this.hosting.refreshFromProvider(await this.requireDomain(userId, zoneId));

    return await this.get(userId, zoneId);
  }

  /** Customers delete domains they added themselves, once no service uses them anymore. */
  async delete(userId: string, zoneId: string): Promise<void> {
    const zone = await this.requireDomain(userId, zoneId);

    if (!isDeletableBy(zone, userId)) {
      throw new ForbiddenException('This domain was added by an administrator');
    }

    await this.assertUnused(zone);
    await this.ownDomains.remove(zone);
  }

  async listRecords(userId: string, zoneId: string): Promise<DnsRecordView[]> {
    return await this.records.list(await this.scopeOf(userId, zoneId, 'read'));
  }

  async createRecord(userId: string, zoneId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.create(await this.scopeOf(userId, zoneId, 'write'), input);
  }

  async updateRecord(userId: string, zoneId: string, recordId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.update(await this.scopeOf(userId, zoneId, 'write'), recordId, input);
  }

  async deleteRecord(userId: string, zoneId: string, recordId: string): Promise<void> {
    await this.records.delete(await this.scopeOf(userId, zoneId, 'write'), recordId);
  }

  async listAssignableServices(userId: string, zoneId: string): Promise<DnsAssignableServiceView[]> {
    const zone = await this.requireDomain(userId, zoneId);

    return zone.ownerUserId === userId ? await this.details.listAssignableServices(zone, userId) : [];
  }

  async assign(
    userId: string,
    zoneId: string,
    target: { subscriptionId: string; itemId: string },
  ): Promise<DnsDomainDetailView> {
    const zone = await this.requireDomain(userId, zoneId);

    if (zone.ownerUserId !== userId) {
      throw new ForbiddenException('This domain was assigned by an administrator');
    }

    // Checks ownership of the service, the active add-on and suspension.
    const ctx = await this.access.assertAccess(target.subscriptionId, target.itemId, { userId });
    const reason = await this.loadReadOnlyReason(zone, userId, await this.ownDomains.customerState(userId));

    if (reason === 'suspended') throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);

    await this.assignments.assignDomain(ctx, zone, {
      // A read-only domain never becomes writable through another service.
      access: reason === 'access' ? 'read' : ctx.limits.defaultAccess,
      origin: 'customer',
    });

    return await this.get(userId, zoneId);
  }

  async unassign(userId: string, zoneId: string, grantId: string): Promise<void> {
    const grant = await this.grants.findByIdAndZoneId(grantId, zoneId);

    if (!grant || grant.scope !== 'zone' || grant.subscription?.userId !== userId) {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    await this.assignments.unassignDomain(grant, { userId });
  }

  /** A domain of the customer: owned, or assigned to one of their services by an admin. 404 for everything else. */
  private async requireDomain(
    userId: string,
    zoneId: string,
    knownGrants?: readonly DnsZoneGrantRecord[],
  ): Promise<DnsZoneRecord> {
    const zone = userId ? await this.zones.findById(zoneId) : null;

    if (zone?.kind === 'customer') {
      if (zone.ownerUserId === userId) return zone;

      const grants = knownGrants ?? (await this.grants.findByUserId(userId));

      if (grants.some((grant) => grant.scope === 'zone' && grant.zoneId === zoneId)) return zone;
    }

    throw new NotFoundException(`Domain ${zoneId} not found`);
  }

  private async assertUnused(zone: DnsZoneRecord): Promise<void> {
    if ((await this.grants.findByZoneId(zone.id)).length > 0) {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: DNS_DOMAIN_ERROR_CODES.assigned,
        message: 'The domain is still assigned to services; remove it from them first',
      });
    }
  }

  private async scopeOf(userId: string, zoneId: string, mode: 'read' | 'write'): Promise<DnsRecordScope> {
    const zone = await this.requireDomain(userId, zoneId);
    const state = await this.ownDomains.customerState(userId);

    if (mode === 'write') {
      const reason = await this.loadReadOnlyReason(zone, userId, state);

      if (reason === 'suspended') throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);

      if (reason) throw readOnlyDomain();
    }

    return await this.details.scopeOf(zone, { recordQuota: state.recordQuota, asAdmin: false });
  }

  /** Read from the database for every change (never from a view built earlier). */
  private async loadReadOnlyReason(
    zone: DnsZoneRecord,
    userId: string,
    state: DnsCustomerState,
  ): Promise<DnsDomainReadOnlyReason> {
    const grants = this.grantsOf(zone, await this.grants.findByUserId(userId));
    const services = await this.details.servicesOf(grants);

    return readOnlyReasonOf(grants, services, state, accountView(zone, await this.details.accountsOf([zone])));
  }

  /** Those for the whole domain. */
  private grantsOf(zone: DnsZoneRecord, grants: readonly DnsZoneGrantRecord[]): DnsZoneGrantRecord[] {
    return grants.filter((grant) => grant.scope === 'zone' && grant.zoneId === zone.id);
  }
}
