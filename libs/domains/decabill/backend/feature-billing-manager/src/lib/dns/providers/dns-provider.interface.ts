import type { ProviderEnvDefaultField } from '../../dto/provider-detail.dto';
import type { ProviderSettingDefinition } from '../../utils/provider-settings.types';
import type { DnsRecordType, DnsZoneStatus } from '../constants/dns.constants';

/** A zone as the provider reports it. */
export interface DnsProviderZone {
  /** Provider reference (e.g. Cloudflare zone id), stored as `provider_zone_ref`. */
  ref: string;
  /** Zone apex (lower case, punycode). */
  name: string;
  status: DnsZoneStatus;
  /** Nameservers the domain must be delegated to (customer zones). */
  nameservers: string[];
}

/** A record as the provider reports it (names are absolute, lower case, without trailing dot). */
export interface DnsProviderRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  priority?: number | null;
  proxied?: boolean | null;
}

export interface DnsProviderRecordInput {
  type: DnsRecordType;
  /** Absolute name (already confined to the zone / grant by the caller). */
  name: string;
  content: string;
  /** `1` = automatic. */
  ttl: number;
  priority?: number;
  proxied?: boolean;
}

export interface DnsProviderRecordFilter {
  /** Exact absolute name. */
  name?: string;
  /** Only `root` and names below it (the provider may pre-filter; callers filter again). */
  withinName?: string;
  type?: DnsRecordType;
}

export interface DnsProviderCapabilities {
  recordTypes: readonly DnsRecordType[];
  /** The provider can create (and delete) zones in the operator account (customer zone self-service). */
  zoneCreation: boolean;
  /** Records can be proxied by the provider (A / AAAA / CNAME). */
  proxied: boolean;
}

/** DNSSEC of a zone; `ds` is what the registry of the domain has to publish (null until the zone is signed). */
export interface DnsZoneDnssec {
  enabled: boolean;
  ds: { keyTag: number; algorithm: number; digestType: number; digest: string; publicKey?: string } | null;
}

/** Result of checking the credentials of a customer's account (codes only, never provider responses). */
export type DnsAccountCheck = 'valid' | 'missing' | 'rejected' | 'read_only' | 'unreachable';

/**
 * Accounts of customers ("bring your own DNS"), like `supportsCustomerCloudAccounts` of the server providers. Optional:
 * providers without it can only be used with the operator's credentials.
 */
export interface DnsProviderAccounts {
  /** Credential fields customers fill in (stored encrypted, never returned). */
  readonly fields: readonly ProviderEnvDefaultField[];
  /**
   * The provider bound to one account. Strict: every call uses exactly these credentials and never falls back to the
   * operator's settings; zones outside the account are treated as not found.
   */
  bind(credentials: Readonly<Record<string, string>>): DnsAccountProvider;
}

/** A provider working with the credentials of one customer account. */
export interface DnsAccountProvider extends DnsProvider {
  /** Whether the credentials are accepted. Never throws. */
  verifyCredentials(): Promise<DnsAccountCheck>;
  /** Zones of the account (the customer picks existing ones). */
  listZones(): Promise<DnsProviderZone[]>;
  findZoneByName(name: string): Promise<DnsProviderZone | null>;
  createZone(name: string): Promise<DnsProviderZone>;
}

/**
 * DNS provider (`BILLING_DEFAULT_DNS_PROVIDER`, built-in: Cloudflare; more via `DYNAMIC_DNS_PROVIDERS`).
 * Credentials are read per call inside the tenant context, so each tenant may use its own provider account.
 * Callers validate and confine names; providers must still never act outside the given zone reference.
 */
export interface DnsProvider {
  getType(): string;
  getDisplayName(): string;
  getCapabilities(): DnsProviderCapabilities;
  /** Console settings (credentials etc.), shown under Administration → Settings → Providers → DNS. */
  readonly settings?: readonly ProviderSettingDefinition[];
  /** Set when customers may connect accounts of their own. */
  readonly accounts?: DnsProviderAccounts;
  /** Whether the provider has the credentials it needs in the current tenant context. */
  isConfigured(): boolean;
  /** Whether `ref` is syntactically a zone reference of this provider (checked before any call). */
  isValidZoneRef(ref: string): boolean;
  getZone(ref: string): Promise<DnsProviderZone | null>;
  findZoneByName?(name: string): Promise<DnsProviderZone | null>;
  createZone?(name: string): Promise<DnsProviderZone>;
  deleteZone?(ref: string): Promise<void>;
  /** Both or none: signing of the zone. */
  getDnssec?(ref: string): Promise<DnsZoneDnssec>;
  setDnssec?(ref: string, enabled: boolean): Promise<DnsZoneDnssec>;
  listRecords(ref: string, filter?: DnsProviderRecordFilter): Promise<DnsProviderRecord[]>;
  getRecord(ref: string, recordId: string): Promise<DnsProviderRecord | null>;
  createRecord(ref: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord>;
  updateRecord(ref: string, recordId: string, input: DnsProviderRecordInput): Promise<DnsProviderRecord>;
  deleteRecord(ref: string, recordId: string): Promise<void>;
}

/**
 * Provider failure. `retryable` marks transient problems (network, rate limit, provider outage); `status` is the
 * provider's HTTP status when known. Messages never contain credentials.
 */
export class DnsProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DnsProviderError';
  }
}
