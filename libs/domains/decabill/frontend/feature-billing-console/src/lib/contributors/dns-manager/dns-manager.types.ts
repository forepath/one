import type {
  CustomerDnsAccountMode,
  DnsGrantAccess,
  DnsGrantScope,
  DnsLabelMode,
  DnsZoneKind,
  DnsZoneStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** DNS Manager add-on of a service (`…/items/:itemId/dns-manager`). */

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
    providerName: string;
    /** Kept in an own DNS account of the customer instead of at the operator's provider. */
    inCustomerAccount: boolean;
    lastVerifiedAt: string | null;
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
  /** Whether own domains of this service may / must be in the customer's own DNS account (plan). */
  dnsAccountMode?: CustomerDnsAccountMode;
  /** Own domains of the customer that can be assigned to this service. */
  availableDomains?: Array<{ id: string; name: string }>;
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
  /** Set when another add-on manages the record (read-only here). */
  owner?: { module: string; label: string } | null;
}

export interface DnsRecordInput {
  type: string;
  name?: string;
  content: string;
  ttl?: number;
  priority?: number | null;
  proxied?: boolean;
}
