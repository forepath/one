import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

import {
  CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH,
  type CustomerCloudAccountStatus,
} from '../../cloud-accounts/constants/customer-cloud.constants';
import type { ProviderEnvDefaultField } from '../../dto/provider-detail.dto';
import type { DnsZoneStatus } from '../constants/dns.constants';

export class CreateCustomerDnsAccountDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  providerType!: string;

  /** Values by the provider's credential field key (e.g. `CLOUDFLARE_API_TOKEN`); write-only. */
  @IsObject()
  credentials!: Record<string, string>;
}

export class UpdateCustomerDnsAccountDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH)
  name?: string;

  /** New credentials (rotation). Omitted: unchanged; given values replace all credential fields. */
  @IsOptional()
  @IsObject()
  credentials?: Record<string, string>;

  /** No further domains can be connected through inactive accounts; connected ones keep working. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Admins may only lock (`false`) and unlock (`true`) an account (never see or change credentials). */
export class AdminUpdateCustomerDnsAccountDto {
  @IsBoolean()
  isActive!: boolean;
}

export interface CustomerDnsAccountResponseDto {
  id: string;
  userId: string;
  name: string;
  providerType: string;
  providerName: string;
  status: CustomerCloudAccountStatus;
  lastVerifiedAt: string | null;
  /** Client-safe code (`CustomerCloudVerificationError`) of the last failed verification. */
  lastVerificationError: string | null;
  isActive: boolean;
  /** Locked by staff: only staff can activate it again. */
  lockedAt: string | null;
  /** Which credential fields have a value (never the values). */
  credentialsConfigured: Record<string, boolean>;
  /** Domains connected through the account. */
  domainCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDnsAccountListResponseDto {
  items: CustomerDnsAccountResponseDto[];
  total: number;
}

export interface CustomerDnsProviderOptionDto {
  type: string;
  displayName: string;
  credentialFields: ProviderEnvDefaultField[];
}

export interface CustomerDnsAccountOptionsResponseDto {
  providers: CustomerDnsProviderOptionDto[];
}

/** A zone in the customer's account that can be connected. */
export interface CustomerDnsAccountZoneDto {
  name: string;
  status: DnsZoneStatus;
  connected: boolean;
}

/** A domain connected through the account. */
export interface CustomerDnsAccountDomainDto {
  id: string;
  name: string;
  status: DnsZoneStatus;
  serviceCount: number;
  createdAt: string;
}
