/** DNS providers and zones (`/admin/billing/dns`); the DNS Manager add-on types live in its contributor. */

export type DnsZoneKind = 'platform' | 'customer';
export type DnsZoneStatus = 'pending' | 'active' | 'error';
export type DnsGrantScope = 'zone' | 'subdomain';
export type DnsGrantAccess = 'read' | 'write';
export type DnsLabelMode = 'generated' | 'custom' | 'custom_or_generated';

export const DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'CAA', 'NS'] as const;
export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number];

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
  /** Own DNS account of the customer the zone lives in; null: the operator's provider account. */
  customerDnsAccountId?: string | null;
  createdAtProvider: boolean;
  createdBy?: 'admin' | 'customer';
  activatedAt?: string | null;
  /** List only: customer, services using the zone, subdomains in use. */
  ownerEmail?: string | null;
  serviceCount?: number;
  subdomainCount?: number;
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
