import type {
  CustomerDnsAccountRecord,
  DnsGrantAccess,
  DnsZoneCreator,
  DnsZoneRecord,
  DnsZoneStatus,
  ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';

/** What a customer may do with own domains, from the DNS add-ons of their services (or the offered catalog add-on). */
export interface DnsCustomerState {
  /** A service has the add-on or an orderable plan offers it. */
  available: boolean;
  allowCustomerZones: boolean;
  /**
   * Domains may be added to own DNS accounts of the customer. Independent of `available` and the plans, so they can be
   * prepared; assigning them to a service needs a plan that allows it.
   */
  allowDnsAccounts: boolean;
  /** Access of domains without a service (the strictest configured one). */
  defaultAccess: DnsGrantAccess;
  recordQuota: number;
}

/** Why the caller cannot change the records of a domain (null: they can). */
export type DnsDomainReadOnlyReason = 'access' | 'suspended' | 'unavailable' | 'account' | null;

/** Own DNS account a domain lives in. */
export interface DnsDomainAccountView {
  id: string;
  name: string;
  status: string;
}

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
  kind: DnsZoneRecord['kind'];
  ownerUserId: string | null;
  ownerEmail: string | null;
  /** DNS provider the zone is kept at. */
  providerName: string;
  description: string | null;
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  subdomains: DnsAdminSubdomainView[];
}

/** The accounts that domains are in, by id. */
export type DnsAccountSummaries = ReadonlyMap<string, CustomerDnsAccountRecord>;

/** The services that domains are assigned to, by subscription. */
export type DnsServicesBySubscription = ReadonlyMap<string, readonly ServiceRecord[]>;
