import type { DnsGrantScope, DnsProvider, DnsZoneRecord } from '@forepath/decabill/backend/util-contributor-host';

/**
 * What a caller may work on: a whole zone or one subdomain of it, reached through a service (grant) or, for a
 * customer's own domain, directly. Access is checked by whoever builds the scope.
 */
export interface DnsRecordScope {
  zone: DnsZoneRecord;
  scope: DnsGrantScope;
  /** Absolute name every record has to be at or below. */
  root: string;
  provider: DnsProvider;
  recordQuota: number;
  asAdmin: boolean;
  subscriptionId: string | null;
  grantId: string | null;
}

export interface DnsRecordView {
  id: string;
  type: string;
  name: string;
  relativeName: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean | null;
  /** Managed by the platform (zone apex SOA / NS): never editable here. */
  protected: boolean;
  /** Set when another add-on manages the record (read-only here). */
  owner: { module: string; label: string } | null;
}

export interface DnsRecordInput {
  type: string;
  name?: string;
  content: string;
  ttl?: number;
  priority?: number | null;
  proxied?: boolean;
}
