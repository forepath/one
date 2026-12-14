/** DNS providers, zones and the DNS Manager add-on (`/admin/billing/dns`, `…/items/:itemId/dns-manager`). */

export type DnsZoneKind = 'platform' | 'customer';
export type DnsZoneStatus = 'pending' | 'active' | 'error';
export type DnsGrantScope = 'zone' | 'subdomain';
export type DnsGrantAccess = 'read' | 'write';
export type DnsLabelMode = 'generated' | 'custom' | 'custom_or_generated';

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'] as const;
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

/** Catalog key / module key / tab id of the first-party DNS Manager add-on. */
export const DNS_MANAGER_MODULE_KEY = 'dns-manager';
export const DNS_MANAGER_TAB_ID = 'dns-manager';

export interface DnsProviderSummary {
  type: string;
  displayName: string;
  configured: boolean;
  isDefault: boolean;
  capabilities: { recordTypes: string[]; zoneCreation: boolean; proxied: boolean };
}

export interface DnsZone {
  id: string;
  name: string;
  kind: DnsZoneKind;
  providerType: string;
  providerZoneRef: string;
  status: DnsZoneStatus;
  nameservers: string[];
  isServiceHostnameZone: boolean;
  allowCustomerSubdomains: boolean;
  ownerUserId: string | null;
  createdAtProvider: boolean;
  description: string | null;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDnsZoneInput {
  name: string;
  kind: DnsZoneKind;
  providerType?: string;
  providerZoneRef?: string;
  createAtProvider?: boolean;
  isServiceHostnameZone?: boolean;
  allowCustomerSubdomains?: boolean;
  ownerUserId?: string | null;
  description?: string | null;
}

export interface UpdateDnsZoneInput {
  providerZoneRef?: string;
  isServiceHostnameZone?: boolean;
  allowCustomerSubdomains?: boolean;
  ownerUserId?: string | null;
  description?: string | null;
}

export interface DnsZonePlanOffer {
  planId: string;
  planName?: string | null;
  labelMode: DnsLabelMode;
}

/** A zone one plan offers (plan settings: the way back of {@link DnsZonePlanOffer}). */
export interface DnsPlanZoneOffer {
  zoneId: string;
  zoneName?: string | null;
  labelMode: DnsLabelMode;
}

/** "Generate": a free label held for this service (15 minutes) until "Add subdomain" claims it. */
export interface DnsSubdomainSuggestion {
  zoneId: string;
  label: string;
  name: string;
  expiresAt: string;
}

export interface DnsGrant {
  id: string;
  scope: DnsGrantScope;
  label: string | null;
  root: string;
  access: DnsGrantAccess;
  writable: boolean;
  origin: string;
  zone: {
    id: string;
    name: string;
    kind: DnsZoneKind;
    status: DnsZoneStatus;
    nameservers: string[];
    providerType: string;
  };
  createdAt: string;
}

export interface DnsZoneOffer {
  zoneId: string;
  zoneName: string;
  labelMode: DnsLabelMode;
  canClaim: boolean;
}

export interface DnsManagerOverview {
  grants: DnsGrant[];
  offers: DnsZoneOffer[];
  limits: {
    defaultAccess: DnsGrantAccess;
    recordQuota: number;
    subdomainLimit: number;
    allowCustomerZones: boolean;
    subdomainCount: number;
    customerZoneCount: number;
  };
  capabilities: { recordTypes: string[]; proxied: boolean };
  isAdminView: boolean;
}

export interface DnsRecord {
  id: string;
  type: string;
  name: string;
  relativeName: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean | null;
  protected: boolean;
}

export interface DnsRecordInput {
  type: string;
  name?: string;
  content: string;
  ttl?: number;
  priority?: number | null;
  proxied?: boolean;
}
