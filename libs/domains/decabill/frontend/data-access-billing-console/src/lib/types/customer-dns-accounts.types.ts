import type { ProviderEnvDefaultField } from './billing.types';
import type { CustomerCloudAccountMode, CustomerCloudAccountStatus } from './customer-cloud-accounts.types';
import type { DnsZoneStatus } from './dns.types';

/** Whether own domains of a plan's services may / must be in an own DNS account of the customer. */
export type CustomerDnsAccountMode = CustomerCloudAccountMode;

/** A customer's own account at a DNS provider (e.g. their Cloudflare account); credentials are write-only. */
export interface CustomerDnsAccount {
  id: string;
  userId: string;
  name: string;
  providerType: string;
  providerName: string;
  status: CustomerCloudAccountStatus;
  lastVerifiedAt: string | null;
  /** Client-safe error code of the last failed verification. */
  lastVerificationError: string | null;
  isActive: boolean;
  /** Locked by staff: only staff can activate it again. */
  lockedAt: string | null;
  /** Which credential fields have a value (never the values). */
  credentialsConfigured: Record<string, boolean>;
  domainCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDnsAccountListResponse {
  items: CustomerDnsAccount[];
  total: number;
}

export interface CustomerDnsAccountListParams {
  search?: string;
  limit?: number;
  offset?: number;
}

export interface CustomerDnsProviderOption {
  type: string;
  displayName: string;
  credentialFields: ProviderEnvDefaultField[];
}

export interface CustomerDnsAccountOptions {
  providers: CustomerDnsProviderOption[];
}

/** A zone that exists in the account at the provider. */
export interface CustomerDnsAccountZone {
  name: string;
  status: DnsZoneStatus;
  connected: boolean;
}

/** A domain connected through the account. */
export interface CustomerDnsAccountDomain {
  id: string;
  name: string;
  status: DnsZoneStatus;
  serviceCount: number;
  createdAt: string;
}

export interface CreateCustomerDnsAccountDto {
  name: string;
  providerType: string;
  credentials: Record<string, string>;
}

export interface UpdateCustomerDnsAccountDto {
  name?: string;
  credentials?: Record<string, string>;
  isActive?: boolean;
}
