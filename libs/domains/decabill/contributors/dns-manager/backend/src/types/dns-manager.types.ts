import type { DnsManagerActor } from '@decabill/dns-manager-api';
import type {
  CustomerCloudAccountMode,
  DnsGrantAccess,
  DnsLabelMode,
  DnsProvider,
  DnsZoneGrantRecord,
  DnsZoneRecord,
  SubscriptionAddonRecord,
  SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type { DnsManagerLimits } from './dns-manager-limits.types';
import type { DnsRecordScope } from './dns-records.types';

export type { DnsManagerActor };

/** A generated label held for one service until it is claimed or `expiresAt` passes. */
export interface DnsSubdomainSuggestion {
  zoneId: string;
  label: string;
  /** Full name (`label.zone`). */
  name: string;
  expiresAt: string;
}

export interface DnsGrantView {
  id: string;
  scope: DnsZoneGrantRecord['scope'];
  label: string | null;
  /** Absolute name everything of the grant lives under. */
  root: string;
  /** Access stored on the grant. */
  access: DnsGrantAccess;
  /** Whether the caller may change records (admins always). */
  writable: boolean;
  origin: string;
  zone: {
    id: string;
    name: string;
    kind: DnsZoneRecord['kind'];
    status: DnsZoneRecord['status'];
    nameservers: string[];
    providerType: string;
    providerName: string;
    /** Kept in an own DNS account of the customer instead of at the operator's provider. */
    inCustomerAccount: boolean;
    lastVerifiedAt: string | null;
  };
  createdAt: Date;
}

export interface DnsZoneOfferView {
  zoneId: string;
  zoneName: string;
  labelMode: DnsLabelMode;
  /** The caller may claim a subdomain of this zone now. */
  canClaim: boolean;
}

export interface DnsManagerOverview {
  grants: DnsGrantView[];
  offers: DnsZoneOfferView[];
  limits: DnsManagerLimits & { subdomainCount: number; customerZoneCount: number };
  /** Whether own domains of this service may or must be in an own DNS account of the customer (plan). */
  dnsAccountMode: CustomerCloudAccountMode;
  /** Own domains of the service's customer that are not assigned to it yet. */
  availableDomains: Array<{ id: string; name: string }>;
  capabilities: { recordTypes: string[]; proxied: boolean };
  isAdminView: boolean;
}

export interface DnsAccessContext {
  subscription: SubscriptionRecord;
  moduleRow: SubscriptionAddonRecord;
  limits: DnsManagerLimits;
  asAdmin: boolean;
}

export interface DnsGrantContext extends DnsAccessContext {
  grant: DnsZoneGrantRecord;
  zone: DnsZoneRecord;
  provider: DnsProvider;
  records: DnsRecordScope;
}
