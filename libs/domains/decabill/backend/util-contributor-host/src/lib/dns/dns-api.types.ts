import type {
  CustomerCloudAccountMode,
  CustomerCloudAccountStatus,
} from '../servers/constants/customer-cloud.constants';
import type { SubscriptionRecord } from '../platform/service-records.types';

import type {
  DnsGrantAccess,
  DnsGrantScope,
  DnsLabelMode,
  DnsZoneCreator,
  DnsZoneKind,
  DnsZoneStatus,
} from './constants/dns.constants';
import type { DnsProvider } from './dns-provider.interface';

/** Where a domain of a customer is kept: at the operator's provider or in an account of the customer. */
export type DnsZoneLocation = 'operator' | 'account';

/** What contributors see of a zone: a shared zone of the operator or the domain of a customer. */
export interface DnsZoneRecord {
  readonly id: string;
  readonly tenantId: string;
  /** Lower case, punycode, without a dot at the end. */
  readonly name: string;
  readonly kind: DnsZoneKind;
  readonly providerType: string;
  /** Id of the zone at the provider. */
  readonly providerZoneRef: string;
  readonly status: DnsZoneStatus;
  readonly nameservers: string[];
  /** The host names of new services are made in this zone. */
  readonly isServiceHostnameZone: boolean;
  readonly allowCustomerSubdomains: boolean;
  readonly ownerUserId: string | null;
  /** Set when the zone is in an account of the customer. */
  readonly customerDnsAccountId: string | null;
  /** Only zones that were created here are ever deleted at the provider. */
  readonly createdAtProvider: boolean;
  readonly createdBy: DnsZoneCreator;
  /** When it was delegated for the first time. */
  readonly activatedAt: Date | null;
  /** When the owner was told that the unused domain will be removed. */
  readonly expiryWarnedAt: Date | null;
  readonly description: string | null;
  readonly lastVerifiedAt: Date | null;
  readonly createdAt: Date;
}

/** Access of a subscription to a whole zone or to one subdomain. */
export interface DnsZoneGrantRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly subscriptionId: string;
  readonly subscription?: SubscriptionRecord;
  readonly zoneId: string;
  readonly zone?: DnsZoneRecord;
  readonly scope: DnsGrantScope;
  /** The subdomain, or `@` for a whole zone. */
  readonly label: string;
  readonly access: DnsGrantAccess;
  /** `generated` or `custom` for subdomains, otherwise who assigned it: `admin` or `customer`. */
  readonly origin: string;
  readonly createdAt: Date;
}

/** A shared zone that a plan offers for subdomains. */
export interface DnsZoneOfferRecord {
  readonly planId: string;
  readonly zoneId: string;
  readonly zone?: DnsZoneRecord;
  readonly labelMode: DnsLabelMode;
}

/** An account of a customer at a DNS provider, without its credentials. */
export interface CustomerDnsAccountRecord {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly status: CustomerCloudAccountStatus;
}

export interface DueDnsZonesFilter {
  pendingBefore: Date;
  activeBefore: Date;
  limit: number;
}

export interface UnusedDnsZonesFilter {
  announceBefore: Date;
  removeBefore: Date;
  warnedBefore: Date;
  limit: number;
}

/** The zones of the current tenant. */
export interface DnsZonesApi {
  findAll(): Promise<DnsZoneRecord[]>;
  findById(id: string): Promise<DnsZoneRecord | null>;
  findByIdOrThrow(id: string): Promise<DnsZoneRecord>;
  findByIds(ids: string[]): Promise<DnsZoneRecord[]>;
  findByName(name: string): Promise<DnsZoneRecord | null>;
  /** Domains of a customer, by name. */
  findByOwner(userId: string): Promise<DnsZoneRecord[]>;
  countByOwner(userId: string, location: DnsZoneLocation): Promise<number>;
  /** Domains of customers that should be compared with their provider. */
  findDueForCheck(filter: DueDnsZonesFilter): Promise<DnsZoneRecord[]>;
  /** Domains of customers that were never delegated, belong to no service and have to be announced or removed. */
  findUnusedNeverActivated(filter: UnusedDnsZonesFilter): Promise<DnsZoneRecord[]>;
  markChecked(id: string, checkedAt: Date): Promise<void>;
  setExpiryWarnedAt(id: string, warnedAt: Date | null): Promise<void>;
  /** Forgets the zone with its grants. Nothing happens at the provider and no event is sent. */
  delete(id: string): Promise<void>;
}

/** Which subscription may use which zone. The caller checks who may change that. */
export interface DnsZoneGrantsApi {
  /** With their zones. */
  findBySubscriptionId(subscriptionId: string): Promise<DnsZoneGrantRecord[]>;
  /** With its zone. */
  findByIdAndSubscriptionId(id: string, subscriptionId: string): Promise<DnsZoneGrantRecord | null>;
  findByIdAndSubscriptionIdOrThrow(id: string, subscriptionId: string): Promise<DnsZoneGrantRecord>;
  findByZoneId(zoneId: string): Promise<DnsZoneGrantRecord[]>;
  /** With zone and subscription, the oldest first. */
  findByZoneIdWithSubscription(zoneId: string): Promise<DnsZoneGrantRecord[]>;
  /** With zone and subscription. */
  findByIdAndZoneId(id: string, zoneId: string): Promise<DnsZoneGrantRecord | null>;
  /** Grants of all subscriptions of a customer, with zone and subscription. */
  findByUserId(userId: string): Promise<DnsZoneGrantRecord[]>;
  /** Whether the subscription has the whole zone. */
  existsByZoneAndSubscription(zoneId: string, subscriptionId: string): Promise<boolean>;
  existsByZoneAndLabel(zoneId: string, label: string): Promise<boolean>;
  countBySubscriptionAndScope(subscriptionId: string, scope: DnsGrantScope): Promise<number>;
  /** Fails with the unique violation of the database when the label or the zone is taken. */
  create(
    grant: Pick<DnsZoneGrantRecord, 'subscriptionId' | 'zoneId' | 'scope' | 'label' | 'access' | 'origin'>,
  ): Promise<DnsZoneGrantRecord>;
  save(grant: DnsZoneGrantRecord): Promise<DnsZoneGrantRecord>;
  delete(id: string): Promise<void>;
}

/** The shared zones that plans offer, with the zone. */
export interface DnsZoneOffersApi {
  findByPlanId(planId: string): Promise<DnsZoneOfferRecord[]>;
  findByPlanAndZone(planId: string, zoneId: string): Promise<DnsZoneOfferRecord | null>;
}

export interface CreateDnsZoneDetails {
  name: string;
  kind: DnsZoneKind;
  /** The operator's provider. Left out with `customerDnsAccount`. */
  providerType?: string;
  /** Makes the zone when the provider does not have it yet. */
  createAtProvider?: boolean;
  /** Refuses a zone that exists at the provider already. */
  requireNew?: boolean;
  /** Domains of customers need it. */
  ownerUserId?: string | null;
  createdBy?: DnsZoneCreator;
  /** The account of the customer that gets the zone, as `CustomerDnsAccountsApi.requireUsable` returned it. */
  customerDnsAccount?: CustomerDnsAccountRecord;
}

/** Zones at their providers. Sends the events of the zone. */
export interface DnsZoneHostingApi {
  create(details: CreateDnsZoneDetails): Promise<DnsZoneRecord>;
  /** Reads the state at the provider and stores it. `quiet` only reports changes. */
  refreshFromProvider(zone: DnsZoneRecord, options?: { quiet?: boolean }): Promise<DnsZoneRecord>;
  /** Never for zones in accounts of customers. */
  deleteAtProvider(zone: DnsZoneRecord): Promise<void>;
  /** The provider with the credentials that belong to the zone. */
  providerForZone(zone: DnsZoneRecord): Promise<DnsProvider>;
  /** Without credentials of customers, for example to read its name and its possibilities. */
  requireProviderOrNull(type: string): DnsProvider | null;
  /** The provider with the operator's credentials. */
  requireConfiguredProvider(type: string): DnsProvider;
  defaultProviderType(): string;
}

/** Accounts of customers at DNS providers. */
export interface CustomerDnsAccountsApi {
  /** Whether a provider of this installation supports them. */
  isSupported(): boolean;
  /** Whether the domains of a plan's services may or must be in an account of the customer. */
  modeOfPlan(planId: string): Promise<CustomerCloudAccountMode>;
  modesOfPlans(planIds: readonly string[]): Promise<Map<string, CustomerCloudAccountMode>>;
  /** Refuses the request when it is not the customer's own, locked, deactivated or without valid credentials. */
  requireUsable(userId: string, id: string): Promise<CustomerDnsAccountRecord>;
  summaries(ids: readonly (string | null)[]): Promise<Map<string, CustomerDnsAccountRecord>>;
}

/** The host names that services have. */
export interface ServiceHostnamesApi {
  existsByHostname(hostname: string): Promise<boolean>;
}

/** Who leased a label: the key of the contributor and its own reference, for example the id of an installation. */
export interface HostnameLeaseOwner {
  module: string;
  ref: string;
}

/** A random label of the host name zone that a contributor leased for a service, and where its record is. */
export interface HostnameLeaseRecord {
  readonly id: string;
  /** The label, without the zone. */
  readonly hostname: string;
  /** Empty until the record was published. */
  readonly dnsZoneId: string | null;
  readonly dnsRecordRef: string | null;
}

/** Random labels for contributors, as unique as the host names of services. Publishing them is a step of its own. */
export interface HostnameLeasesApi {
  leaseLabel(serviceId: string, owner: HostnameLeaseOwner): Promise<string>;
  listLeases(serviceId: string, owner: HostnameLeaseOwner): Promise<HostnameLeaseRecord[]>;
  recordLeaseDns(leaseId: string, dnsZoneId: string | null, dnsRecordRef: string | null): Promise<void>;
  /** Hands it over to another service of the same customer. Its record has to be published again. */
  moveLease(leaseId: string, serviceId: string): Promise<void>;
  /** Remove its record first. */
  releaseLease(leaseId: string): Promise<void>;
}

/** The address records of leased labels. */
export interface HostnameRecordsApi {
  /** `null` while there is no usable host name zone. */
  fqdnOf(label: string): Promise<string | null>;
  /** Replaces a record of the same name with another address. Fails without a usable zone. */
  publish(label: string, ip: string): Promise<{ dnsZoneId: string | null; dnsRecordRef: string }>;
  unpublish(lease: Pick<HostnameLeaseRecord, 'hostname' | 'dnsZoneId' | 'dnsRecordRef'>): Promise<void>;
  /** Domain of host names that belong to no zone. */
  defaultBaseDomain(): string;
}
