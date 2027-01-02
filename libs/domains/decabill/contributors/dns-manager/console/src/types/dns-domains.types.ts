import type { DnsAccountStatus, DnsGrantAccess, DnsZoneKind, DnsZoneStatus } from './dns-zones.types';

/** Domains page of the DNS add-on (`/contributor/addon/dns-manager/zones` and its admin variant). */

export type DnsDomainReadOnlyReason = 'access' | 'suspended' | 'unavailable' | 'account' | null;

export interface DnsDomainService {
  grantId: string;
  subscriptionId: string;
  /** Null while the service has no server. */
  itemId: string | null;
  name: string;
  subscriptionNumber: string | null;
  access: DnsGrantAccess;
  suspended: boolean;
  removable: boolean;
}

/** An own domain (`own`, zone id) or a subdomain of a platform zone (`subdomain`, grant id). */
export interface DnsDomain {
  id: string;
  type: 'own' | 'subdomain';
  name: string;
  parentZone: string | null;
  /** Own DNS account the domain is in; null: the operator's DNS. */
  dnsAccount: { id: string; name: string; status: DnsAccountStatus } | null;
  status: DnsZoneStatus;
  nameservers: string[];
  services: DnsDomainService[];
  writable: boolean;
  readOnlyReason: DnsDomainReadOnlyReason;
  assignable: boolean;
  deletable: boolean;
  createdBy: 'admin' | 'customer' | null;
  createdAt: string;
  lastVerifiedAt: string | null;
  /** When the unused domain is removed unless it is delegated before. */
  removalAt: string | null;
}

export interface DnsDomainDetail extends DnsDomain {
  capabilities: { recordTypes: string[]; proxied: boolean };
  recordQuota: number;
}

export interface DnsAdminSubdomain {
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

export interface DnsAdminZone extends DnsDomainDetail {
  kind: DnsZoneKind;
  ownerUserId: string | null;
  ownerEmail: string | null;
  /** DNS provider the zone is kept at. */
  providerName: string;
  description: string | null;
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  subdomains: DnsAdminSubdomain[];
}

export interface DnsDomainLimit {
  canAdd: boolean;
  maxDomains: number;
  domainCount: number;
}

export interface DnsDomainList {
  domains: DnsDomain[];
  /** At the operator's DNS; `accounts`: in own DNS accounts. */
  limits: DnsDomainLimit & { accounts: DnsDomainLimit };
}

export interface DnsAssignableService {
  subscriptionId: string;
  itemId: string;
  name: string;
  subscriptionNumber: string | null;
  suspended: boolean;
}

export type DnsDomainTab = 'records' | 'services' | 'subdomains';
export type DnsDomainTypeFilter = '' | DnsDomain['type'];

/** What the facts above the records of a domain are made of. */
export interface DnsDomainFacts {
  nameservers: readonly string[];
  /** Staff only. */
  provider?: string;
  hosting?: string;
  parentZone?: string | null;
  uses?: readonly string[];
  /** 0: no limit. */
  recordQuota: number;
  /** Only domains that are delegated themselves. */
  delegation?: { lastCheckedAt: string | null };
  createdAt: string;
  createdByTeam?: boolean;
  description?: string | null;
}
