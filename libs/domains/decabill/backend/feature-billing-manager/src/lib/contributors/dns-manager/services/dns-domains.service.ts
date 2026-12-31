import { UsersRepository } from '@forepath/identity/backend';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  CustomerCloudAccountMode,
  CustomerCloudAccountStatus,
} from '../../../cloud-accounts/constants/customer-cloud.constants';
import type { DnsGrantAccess, DnsZoneCreator, DnsZoneStatus } from '../../../dns/constants/dns.constants';
import type { DnsZoneGrantEntity } from '../../../dns/entities/dns-zone-grant.entity';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import { DnsZoneGrantsRepository } from '../../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { CustomerDnsAccountsService } from '../../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import {
  DNS_DOMAIN_ERROR_CODES,
  DNS_DOMAIN_EXPIRY_NOTICE_DAYS,
  DNS_MANAGER_MODULE_KEY,
  MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER,
} from '../constants/dns-manager.constants';
import { dnsMaxDomainsPerCustomer, dnsPendingDomainDays } from '../constants/dns-manager.settings';

import { DnsManagerService, isHostingAllowed, readOnlyDomain, type DnsManagerActor } from './dns-manager.service';
import { DnsOwnDomainsService, type DnsCustomerState } from './dns-own-domains.service';
import { DnsRecordsService, type DnsRecordInput, type DnsRecordScope, type DnsRecordView } from './dns-records.service';

const DAY_MS = 24 * 60 * 60_000;

/** Why the caller cannot change the records of a domain (null: they can). */
export type DnsDomainReadOnlyReason = 'access' | 'suspended' | 'unavailable' | 'account' | null;

/** Own DNS account a domain lives in. */
export interface DnsDomainAccountView {
  id: string;
  name: string;
  status: string;
}

type AccountSummaries = Awaited<ReturnType<CustomerDnsAccountsService['summaries']>>;

/** A service a domain (or subdomain) belongs to. */
export interface DnsDomainServiceView {
  grantId: string;
  subscriptionId: string;
  /** Null while the service has no server (not provisioned yet, or being removed). */
  itemId: string | null;
  name: string;
  subscriptionNumber: string | null;
  access: DnsGrantAccess;
  suspended: boolean;
  /** The caller may take the domain off this service. */
  removable: boolean;
}

/**
 * One row of the Domains page: an own domain (`own`, a zone of its own) or a subdomain of a platform zone
 * (`subdomain`, for customers a zone like any other; it belongs to exactly one service).
 */
export interface DnsDomainView {
  /** Zone id (`own`) or grant id (`subdomain`). */
  id: string;
  type: 'own' | 'subdomain';
  name: string;
  /** Subdomains: the platform zone they are part of. */
  parentZone: string | null;
  /** Set when the domain is in an own DNS account of the customer; null: at the operator's provider. */
  dnsAccount: DnsDomainAccountView | null;
  status: DnsZoneStatus;
  nameservers: string[];
  services: DnsDomainServiceView[];
  writable: boolean;
  readOnlyReason: DnsDomainReadOnlyReason;
  /** The caller may assign it to (more of) their services. */
  assignable: boolean;
  /** The caller may remove it now (never while a service uses it). */
  deletable: boolean;
  createdBy: DnsZoneCreator | null;
  createdAt: string;
  lastVerifiedAt: string | null;
  /** When the unused domain is removed if it is not delegated until then. */
  removalAt: string | null;
}

export interface DnsDomainDetailView extends DnsDomainView {
  capabilities: { recordTypes: string[]; proxied: boolean };
  recordQuota: number;
}

export interface DnsDomainListView {
  domains: DnsDomainView[];
  /** `canAdd` / `domainCount`: at the operator's provider; `accounts`: in own DNS accounts of the customer. */
  limits: {
    canAdd: boolean;
    maxDomains: number;
    domainCount: number;
    accounts: { canAdd: boolean; maxDomains: number; domainCount: number };
  };
}

export interface DnsAssignableServiceView {
  subscriptionId: string;
  itemId: string;
  name: string;
  subscriptionNumber: string | null;
  suspended: boolean;
}

export interface DnsAdminSubdomainView {
  grantId: string;
  name: string;
  label: string;
  origin: string;
  access: DnsGrantAccess;
  subscriptionId: string;
  itemId: string | null;
  serviceName: string;
  customerEmail: string | null;
  createdAt: string;
}

export interface DnsAdminZoneView extends DnsDomainDetailView {
  kind: DnsZoneEntity['kind'];
  ownerUserId: string | null;
  ownerEmail: string | null;
  /** DNS provider the zone is kept at. */
  providerName: string;
  description: string | null;
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  subdomains: DnsAdminSubdomainView[];
}

/**
 * Domains of a customer across all services: own domains (added, delegated, filled with records and assigned to
 * services in any order) and the subdomains their services hold. Own domains are reached by ownership here, so the
 * restrictions of the services they are assigned to are applied as well: one read-only or suspended service makes the
 * whole domain read-only on this page.
 */
@Injectable()
export class DnsDomainsService {
  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly grantsRepository: DnsZoneGrantsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly zonesService: DnsZonesService,
    private readonly dnsManager: DnsManagerService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly records: DnsRecordsService,
    private readonly accounts: CustomerDnsAccountsService,
  ) {}

  // ---- Customer ----

  /** Shown in the sidebar when there is something to see or to add. */
  async isVisible(userId: string): Promise<boolean> {
    const state = await this.ownDomains.customerState(userId);

    if (state.allowDnsAccounts || (state.available && state.allowCustomerZones)) return true;

    return (
      (await this.zonesRepository.findByOwner(userId)).length > 0 ||
      (await this.grantsRepository.findByUserId(userId)).length > 0
    );
  }

  /** Admin area: shown once the tenant has a zone. */
  async hasZones(): Promise<boolean> {
    return (await this.zonesRepository.findAll()).length > 0;
  }

  async list(userId: string): Promise<DnsDomainListView> {
    const [zones, grants, state] = await Promise.all([
      this.zonesRepository.findByOwner(userId),
      this.grantsRepository.findByUserId(userId),
      this.ownDomains.customerState(userId),
    ]);
    const items = await this.itemsOf(grants);
    const own = new Map(zones.map((zone) => [zone.id, zone]));

    // Domains an admin assigned to a service without naming the customer as owner.
    for (const grant of grants) {
      if (grant.scope === 'zone' && grant.zone) own.set(grant.zoneId, own.get(grant.zoneId) ?? grant.zone);
    }

    const maxDomains = dnsMaxDomainsPerCustomer();
    const accounts = await this.accountsOf([...own.values()]);
    const inAccounts = zones.filter((zone) => zone.customerDnsAccountId).length;

    return {
      domains: [
        ...[...own.values()].map((zone) =>
          this.ownDomainView(
            zone,
            grants.filter((grant) => grant.scope === 'zone' && grant.zoneId === zone.id),
            items,
            state,
            userId,
            accounts,
          ),
        ),
        ...grants.flatMap((grant) =>
          grant.scope === 'subdomain' && grant.zone ? [this.subdomainView(grant, grant.zone, items)] : [],
        ),
      ].sort((a, b) => a.name.localeCompare(b.name)),
      limits: {
        canAdd: state.available && state.allowCustomerZones,
        maxDomains,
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
    const grants = await this.grantsRepository.findByUserId(userId);
    const [items, state] = await Promise.all([this.itemsOf(grants), this.ownDomains.customerState(userId)]);
    const subdomain = grants.find((grant) => grant.id === id && grant.scope === 'subdomain');

    if (subdomain?.zone) {
      return this.withDetails(this.subdomainView(subdomain, subdomain.zone, items), subdomain.zone, state.recordQuota);
    }

    const zone = await this.requireDomain(userId, id, grants);
    const own = grants.filter((grant) => grant.scope === 'zone' && grant.zoneId === zone.id);
    const view = this.ownDomainView(zone, own, items, state, userId, await this.accountsOf([zone]));

    return this.withDetails(view, zone, zone.customerDnsAccountId ? 0 : state.recordQuota);
  }

  async create(userId: string, name: string, dnsAccountId?: string | null): Promise<DnsDomainDetailView> {
    await this.ownDomains.assertMayAdd(userId, dnsAccountId ? 'account' : 'operator');
    const account = dnsAccountId ? await this.accounts.requireUsable(userId, dnsAccountId) : undefined;
    const zone = await this.ownDomains.create(userId, name, { asAdmin: false, account });

    return await this.get(userId, zone.id);
  }

  async verify(userId: string, zoneId: string): Promise<DnsDomainDetailView> {
    await this.zonesService.refreshFromProvider(await this.requireDomain(userId, zoneId));

    return await this.get(userId, zoneId);
  }

  /** Customers delete domains they added themselves, once no service uses them anymore. */
  async delete(userId: string, zoneId: string): Promise<void> {
    const zone = await this.requireDomain(userId, zoneId);

    if (!this.isDeletable(zone, userId)) {
      throw new ForbiddenException('This domain was added by an administrator');
    }

    await this.assertUnused(zone);
    await this.ownDomains.remove(zone);
  }

  async listRecords(userId: string, zoneId: string): Promise<DnsRecordView[]> {
    return await this.records.list(await this.customerScope(userId, zoneId, 'read'));
  }

  async createRecord(userId: string, zoneId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.create(await this.customerScope(userId, zoneId, 'write'), input);
  }

  async updateRecord(userId: string, zoneId: string, recordId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.update(await this.customerScope(userId, zoneId, 'write'), recordId, input);
  }

  async deleteRecord(userId: string, zoneId: string, recordId: string): Promise<void> {
    await this.records.delete(await this.customerScope(userId, zoneId, 'write'), recordId);
  }

  async listAssignableServices(userId: string, zoneId: string): Promise<DnsAssignableServiceView[]> {
    const zone = await this.requireDomain(userId, zoneId);

    return zone.ownerUserId === userId ? await this.assignableServices(zone, userId) : [];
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
    const ctx = await this.dnsManager.assertAccess(target.subscriptionId, target.itemId, { userId });
    const reason = await this.readOnlyReason(zone, userId, await this.ownDomains.customerState(userId));

    if (reason === 'suspended') throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);

    await this.dnsManager.assignDomain(ctx, zone, {
      // A read-only domain never becomes writable through another service.
      access: reason === 'access' ? 'read' : ctx.limits.defaultAccess,
      origin: 'customer',
    });

    return await this.get(userId, zoneId);
  }

  async unassign(userId: string, zoneId: string, grantId: string): Promise<void> {
    const grant = await this.grantsRepository.findByIdAndZoneId(grantId, zoneId);

    if (!grant || grant.scope !== 'zone' || grant.subscription?.userId !== userId) {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    await this.dnsManager.unassignDomain(grant, { userId });
  }

  // ---- Admin ----

  /** A zone with its customer, services and the subdomains in use. */
  async getAsAdmin(zoneId: string): Promise<DnsAdminZoneView> {
    const zone = await this.zonesRepository.findByIdOrThrow(zoneId);
    const grants = await this.grantsRepository.findByZoneIdWithSubscription(zone.id);
    const items = await this.itemsOf(grants);
    const emails = await this.emailsOf([
      ...grants.map((grant) => grant.subscription?.userId ?? null),
      zone.ownerUserId,
    ]);
    const isCustomerZone = zone.kind === 'customer';
    const view: DnsDomainView = {
      ...this.baseView(zone, await this.accountsOf([zone])),
      services: grants
        .filter((grant) => grant.scope === 'zone')
        .map((grant) => this.serviceView(grant, items, { removable: true })),
      writable: isCustomerZone,
      readOnlyReason: null,
      assignable: isCustomerZone,
      deletable: grants.length === 0,
      removalAt: this.removalAt(zone, grants),
    };

    return {
      ...this.withDetails(view, zone, 0),
      kind: zone.kind,
      ownerUserId: zone.ownerUserId,
      ownerEmail: zone.ownerUserId ? (emails.get(zone.ownerUserId) ?? null) : null,
      providerName: this.zonesService.requireProviderOrNull(zone.providerType)?.getDisplayName() ?? zone.providerType,
      description: zone.description ?? null,
      isServiceHostnameZone: zone.isServiceHostnameZone,
      allowCustomerSubdomains: zone.allowCustomerSubdomains,
      subdomains: grants
        .filter((grant) => grant.scope === 'subdomain')
        .map((grant) => {
          const service = this.serviceView(grant, items, { removable: false });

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
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async listRecordsAsAdmin(zoneId: string): Promise<DnsRecordView[]> {
    return await this.records.list(await this.adminScope(zoneId));
  }

  async createRecordAsAdmin(zoneId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.create(await this.adminScope(zoneId), input);
  }

  async updateRecordAsAdmin(zoneId: string, recordId: string, input: DnsRecordInput): Promise<DnsRecordView> {
    return await this.records.update(await this.adminScope(zoneId), recordId, input);
  }

  async deleteRecordAsAdmin(zoneId: string, recordId: string): Promise<void> {
    await this.records.delete(await this.adminScope(zoneId), recordId);
  }

  /** Services of the domain's customer; without a customer (owner or first service) there is nothing to choose from. */
  async listAssignableServicesAsAdmin(zoneId: string): Promise<DnsAssignableServiceView[]> {
    const zone = await this.requireCustomerZone(zoneId);
    const grants = await this.grantsRepository.findByZoneIdWithSubscription(zone.id);
    const userId = zone.ownerUserId ?? grants.find((grant) => grant.subscription)?.subscription?.userId;

    return userId ? await this.assignableServices(zone, userId) : [];
  }

  async assignAsAdmin(
    zoneId: string,
    target: { subscriptionId: string; itemId: string; access?: DnsGrantAccess },
  ): Promise<DnsAdminZoneView> {
    const zone = await this.requireCustomerZone(zoneId);
    const ctx = await this.dnsManager.assertAccess(target.subscriptionId, target.itemId, { asAdmin: true });

    await this.dnsManager.assignDomain(ctx, zone, {
      access: target.access ?? ctx.limits.defaultAccess,
      origin: 'admin',
    });

    return await this.getAsAdmin(zoneId);
  }

  async unassignAsAdmin(zoneId: string, grantId: string): Promise<void> {
    const grant = await this.grantsRepository.findByIdAndZoneId(grantId, zoneId);

    if (!grant || grant.scope !== 'zone') {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    await this.dnsManager.unassignDomain(grant, { asAdmin: true } satisfies DnsManagerActor);
  }

  // ---- Internals ----

  /** A domain of the customer: owned, or assigned to one of their services by an admin. 404 for everything else. */
  private async requireDomain(
    userId: string,
    zoneId: string,
    knownGrants?: readonly DnsZoneGrantEntity[],
  ): Promise<DnsZoneEntity> {
    const zone = userId ? await this.zonesRepository.findById(zoneId) : null;

    if (zone?.kind === 'customer') {
      if (zone.ownerUserId === userId) return zone;

      const grants = knownGrants ?? (await this.grantsRepository.findByUserId(userId));

      if (grants.some((grant) => grant.scope === 'zone' && grant.zoneId === zoneId)) return zone;
    }

    throw new NotFoundException(`Domain ${zoneId} not found`);
  }

  private async requireCustomerZone(zoneId: string): Promise<DnsZoneEntity> {
    const zone = await this.zonesRepository.findByIdOrThrow(zoneId);

    if (zone.kind !== 'customer') {
      // Records of platform zones include the host names of all services: they are changed at the provider only.
      throw new BadRequestException('Only domains of customers can be managed here');
    }

    return zone;
  }

  private async assertUnused(zone: DnsZoneEntity): Promise<void> {
    if ((await this.grantsRepository.findByZoneId(zone.id)).length > 0) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: DNS_DOMAIN_ERROR_CODES.assigned,
        message: 'The domain is still assigned to services; remove it from them first',
      });
    }
  }

  private async customerScope(userId: string, zoneId: string, mode: 'read' | 'write'): Promise<DnsRecordScope> {
    const zone = await this.requireDomain(userId, zoneId);
    const state = await this.ownDomains.customerState(userId);

    if (mode === 'write') {
      const reason = await this.readOnlyReason(zone, userId, state);

      if (reason === 'suspended') throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);

      if (reason) throw readOnlyDomain();
    }

    return await this.scopeOf(zone, { recordQuota: state.recordQuota, asAdmin: false });
  }

  private async adminScope(zoneId: string): Promise<DnsRecordScope> {
    return await this.scopeOf(await this.requireCustomerZone(zoneId), { recordQuota: 0, asAdmin: true });
  }

  private async scopeOf(
    zone: DnsZoneEntity,
    options: { recordQuota: number; asAdmin: boolean },
  ): Promise<DnsRecordScope> {
    return {
      zone,
      scope: 'zone',
      root: zone.name,
      provider: await this.zonesService.providerForZone(zone),
      subscriptionId: null,
      grantId: null,
      ...options,
    };
  }

  /** Read from the database for every change (never from a view built earlier). */
  private async readOnlyReason(
    zone: DnsZoneEntity,
    userId: string,
    state: DnsCustomerState,
  ): Promise<DnsDomainReadOnlyReason> {
    const grants = (await this.grantsRepository.findByUserId(userId)).filter(
      (grant) => grant.scope === 'zone' && grant.zoneId === zone.id,
    );
    const items = await this.itemsOf(grants);

    return this.reasonOf(grants, items, state, this.accountView(zone, await this.accountsOf([zone])));
  }

  private reasonOf(
    grants: readonly DnsZoneGrantEntity[],
    items: ReadonlyMap<string, SubscriptionItemEntity[]>,
    state: DnsCustomerState,
    account: DnsDomainAccountView | null,
  ): DnsDomainReadOnlyReason {
    if (grants.some((grant) => (items.get(grant.subscriptionId) ?? []).some((item) => !!item.suspendedAt))) {
      return 'suspended';
    }

    if (grants.some((grant) => grant.access === 'read')) return 'access';

    // Nothing can be changed until the customer fixed the credentials.
    if (account?.status === CustomerCloudAccountStatus.INVALID) return 'account';

    if (grants.length > 0) return null;

    // Domains in own accounts can be prepared before a plan offers the add-on.
    if (!(account ? state.allowDnsAccounts : state.available)) return 'unavailable';

    return state.defaultAccess === 'read' ? 'access' : null;
  }

  private isDeletable(zone: DnsZoneEntity, userId: string): boolean {
    return zone.ownerUserId === userId && zone.createdBy === 'customer';
  }

  private ownDomainView(
    zone: DnsZoneEntity,
    grants: readonly DnsZoneGrantEntity[],
    items: ReadonlyMap<string, SubscriptionItemEntity[]>,
    state: DnsCustomerState,
    userId: string,
    accounts: AccountSummaries,
  ): DnsDomainView {
    const base = this.baseView(zone, accounts);
    const readOnlyReason = this.reasonOf(grants, items, state, base.dnsAccount);

    return {
      ...base,
      services: grants.map((grant) =>
        this.serviceView(grant, items, {
          removable:
            grant.origin !== 'admin' &&
            readOnlyReason !== 'suspended' &&
            !(grant.access === 'read' && state.defaultAccess === 'write'),
        }),
      ),
      writable: readOnlyReason === null,
      readOnlyReason,
      assignable: zone.ownerUserId === userId && readOnlyReason !== 'suspended' && readOnlyReason !== 'unavailable',
      deletable: grants.length === 0 && this.isDeletable(zone, userId),
      removalAt: this.removalAt(zone, grants),
    };
  }

  private subdomainView(
    grant: DnsZoneGrantEntity,
    zone: DnsZoneEntity,
    items: ReadonlyMap<string, SubscriptionItemEntity[]>,
  ): DnsDomainView {
    const service = this.serviceView(grant, items, { removable: false });
    const readOnlyReason: DnsDomainReadOnlyReason = service.suspended
      ? 'suspended'
      : grant.access === 'read'
        ? 'access'
        : service.itemId
          ? null
          : 'unavailable';

    return {
      id: grant.id,
      type: 'subdomain',
      name: `${grant.label}.${zone.name}`,
      parentZone: zone.name,
      dnsAccount: null,
      status: zone.status,
      nameservers: [],
      services: [service],
      writable: readOnlyReason === null,
      readOnlyReason,
      assignable: false,
      deletable: false,
      createdBy: null,
      createdAt: new Date(grant.createdAt).toISOString(),
      lastVerifiedAt: null,
      removalAt: null,
    };
  }

  private baseView(
    zone: DnsZoneEntity,
    accounts: AccountSummaries,
  ): Pick<
    DnsDomainView,
    | 'id'
    | 'type'
    | 'name'
    | 'parentZone'
    | 'dnsAccount'
    | 'status'
    | 'nameservers'
    | 'createdBy'
    | 'createdAt'
    | 'lastVerifiedAt'
  > {
    return {
      id: zone.id,
      type: 'own',
      name: zone.name,
      parentZone: null,
      dnsAccount: this.accountView(zone, accounts),
      status: zone.status,
      nameservers: zone.nameservers ?? [],
      createdBy: zone.createdBy,
      createdAt: new Date(zone.createdAt).toISOString(),
      lastVerifiedAt: zone.lastVerifiedAt ? new Date(zone.lastVerifiedAt).toISOString() : null,
    };
  }

  private async accountsOf(zones: readonly DnsZoneEntity[]): Promise<AccountSummaries> {
    return await this.accounts.summaries(zones.map((zone) => zone.customerDnsAccountId ?? null));
  }

  private accountView(zone: DnsZoneEntity, accounts: AccountSummaries): DnsDomainAccountView | null {
    const account = zone.customerDnsAccountId ? accounts.get(zone.customerDnsAccountId) : undefined;

    return account ? { id: account.id, name: account.name, status: account.status } : null;
  }

  private withDetails(view: DnsDomainView, zone: DnsZoneEntity, recordQuota: number): DnsDomainDetailView {
    const capabilities = this.zonesService.requireProviderOrNull(zone.providerType)?.getCapabilities();

    return {
      ...view,
      capabilities: {
        recordTypes: [...(capabilities?.recordTypes ?? [])],
        proxied: capabilities?.proxied === true,
      },
      recordQuota,
    };
  }

  private serviceView(
    grant: DnsZoneGrantEntity,
    items: ReadonlyMap<string, SubscriptionItemEntity[]>,
    options: { removable: boolean },
  ): DnsDomainServiceView {
    const own = items.get(grant.subscriptionId) ?? [];
    const item = own.find((entry) => entry.provisioningStatus === 'active') ?? null;
    const number = grant.subscription?.number ?? null;

    return {
      grantId: grant.id,
      subscriptionId: grant.subscriptionId,
      itemId: item?.id ?? null,
      name: item?.displayName?.trim() || item?.hostname?.trim() || number || grant.subscriptionId,
      subscriptionNumber: number,
      access: grant.access,
      suspended: own.some((entry) => !!entry.suspendedAt),
      removable: options.removable,
    };
  }

  /** Same rule as the background check: added by the customer, never delegated, not assigned to a service. */
  private removalAt(zone: DnsZoneEntity, grants: readonly DnsZoneGrantEntity[]): string | null {
    const days = dnsPendingDomainDays();

    if (
      days === 0 ||
      zone.createdBy !== 'customer' ||
      !(zone.createdAtProvider || zone.customerDnsAccountId) ||
      zone.activatedAt ||
      zone.status === 'active' ||
      grants.length > 0
    ) {
      return null;
    }

    const due = new Date(zone.createdAt).getTime() + days * DAY_MS;
    const noticeFrom = zone.expiryWarnedAt ? new Date(zone.expiryWarnedAt).getTime() : Date.now();
    const afterNotice = noticeFrom + DNS_DOMAIN_EXPIRY_NOTICE_DAYS * DAY_MS;

    return new Date(Math.max(due, afterNotice)).toISOString();
  }

  private async itemsOf(grants: readonly DnsZoneGrantEntity[]): Promise<Map<string, SubscriptionItemEntity[]>> {
    const result = new Map<string, SubscriptionItemEntity[]>();

    for (const item of await this.subscriptionItemsRepository.findBySubscriptionIds([
      ...new Set(grants.map((grant) => grant.subscriptionId)),
    ])) {
      result.set(item.subscriptionId, [...(result.get(item.subscriptionId) ?? []), item]);
    }

    return result;
  }

  private async emailsOf(userIds: Array<string | null>): Promise<Map<string, string>> {
    const result = new Map<string, string>();

    for (const id of new Set(userIds.filter((userId): userId is string => !!userId))) {
      const user = await this.usersRepository.findByIdForTenant(id);

      if (user?.email) result.set(id, user.email);
    }

    return result;
  }

  private async assignableServices(zone: DnsZoneEntity, userId: string): Promise<DnsAssignableServiceView[]> {
    const taken = new Set((await this.grantsRepository.findByZoneId(zone.id)).map((grant) => grant.subscriptionId));
    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
      userId,
      DNS_MANAGER_MODULE_KEY,
    );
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
