import { ORDER_PROVIDER_ACCOUNT_KEY } from '@forepath/decabill/frontend/util-contributor-host';

import type { ProviderEnvDefaultField, ServiceKind } from './billing.types';

/** Whether a plan lets customers run its services in their own cloud account. */
export type CustomerCloudAccountMode = 'prohibited' | 'optional' | 'required';

/** Price set of customer cloud subscriptions (plans, add-ons). */
export type CustomerCloudPricingMode = 'standard' | 'custom';

export type CustomerCloudAccountStatus = 'unverified' | 'valid' | 'invalid';

/** Requested-config key of the chosen cloud account (orders, carts). */
export const CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY = ORDER_PROVIDER_ACCOUNT_KEY;

export interface CustomerCloudAccountServiceTypeRef {
  id: string;
  name: string;
}

export interface CustomerCloudAccount {
  id: string;
  userId: string;
  name: string;
  providerId: string;
  providerName: string;
  /** `domain`: a registrar account. */
  serviceKind?: ServiceKind;
  status: CustomerCloudAccountStatus;
  lastVerifiedAt: string | null;
  /** Client-safe error code of the last failed verification. */
  lastVerificationError: string | null;
  isActive: boolean;
  /** Locked by staff: only staff can activate it again. */
  lockedAt: string | null;
  serviceTypeIds: string[];
  serviceTypes: CustomerCloudAccountServiceTypeRef[];
  /** Which credential fields have a value (never the values). */
  credentialsConfigured: Record<string, boolean>;
  activeServicesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCloudAccountListResponse {
  items: CustomerCloudAccount[];
  total: number;
}

export interface CustomerCloudAccountListParams {
  search?: string;
  /** Only server providers or only domain registrars. */
  kind?: ServiceKind;
  limit?: number;
  offset?: number;
}

export interface CustomerCloudProviderOption {
  id: string;
  displayName: string;
  /** `domain`: a registrar account. */
  serviceKind?: ServiceKind;
  credentialFields: ProviderEnvDefaultField[];
}

export interface CustomerCloudServiceTypeOption {
  id: string;
  name: string;
  description: string | null;
  providerIds: string[];
}

export interface CustomerCloudAccountOptions {
  providers: CustomerCloudProviderOption[];
  serviceTypes: CustomerCloudServiceTypeOption[];
  /** Our addresses, for registrars that only accept requests from allowed ones. */
  outboundAddresses?: string[];
}

export interface CustomerCloudAccountChoice {
  id: string;
  name: string;
  providerId: string;
}

export interface CustomerCloudAccountService {
  subscriptionId: string;
  subscriptionNumber: string | null;
  itemId: string;
  planName: string;
  displayName: string | null;
  hostname: string | null;
  subscriptionStatus: string;
  provisioningStatus: string;
  leftInCustomerCloudAt: string | null;
}

export interface CreateCustomerCloudAccountDto {
  name: string;
  providerId: string;
  credentials: Record<string, string>;
  serviceTypeIds: string[];
}

export interface UpdateCustomerCloudAccountDto {
  name?: string;
  credentials?: Record<string, string>;
  serviceTypeIds?: string[];
  isActive?: boolean;
}
