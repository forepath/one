import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import type { ProviderEnvDefaultField } from '../../dto/provider-detail.dto';
import type { ServiceKind } from '../../utils/service-kind.utils';
import {
  CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH,
  type CustomerCloudAccountStatus,
} from '../constants/customer-cloud.constants';

/** Max service types one account can be assigned to. */
const MAX_SERVICE_TYPES = 100;

export class CreateCustomerCloudAccountDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  providerId!: string;

  /** Credential values by the provider's credential field key (e.g. `HETZNER_API_TOKEN`); write-only. */
  @IsObject()
  credentials!: Record<string, string>;

  /** May be empty or missing: service types can be assigned later. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_TYPES)
  @IsUUID('4', { each: true })
  serviceTypeIds?: string[];
}

export class UpdateCustomerCloudAccountDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_CLOUD_ACCOUNT_NAME_MAX_LENGTH)
  name?: string;

  /** New credentials (rotation). Omitted ⇒ unchanged; given values replace all credential fields. */
  @IsOptional()
  @IsObject()
  credentials?: Record<string, string>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_TYPES)
  @IsUUID('4', { each: true })
  serviceTypeIds?: string[];

  /** Inactive accounts cannot be chosen for new orders; running services keep working. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Admins may only lock (`false`) and unlock (`true`) an account (never see or change credentials). */
export class AdminUpdateCustomerCloudAccountDto {
  @IsBoolean()
  isActive!: boolean;
}

export interface CustomerCloudAccountServiceTypeRefDto {
  id: string;
  name: string;
}

export interface CustomerCloudAccountResponseDto {
  id: string;
  userId: string;
  name: string;
  providerId: string;
  providerName: string;
  /** `domain`: a registrar account. */
  serviceKind: ServiceKind;
  status: CustomerCloudAccountStatus;
  lastVerifiedAt: string | null;
  /** Client-safe error code (`CustomerCloudVerificationError`) of the last failed verification. */
  lastVerificationError: string | null;
  isActive: boolean;
  /** Locked by staff: only staff can activate it again. */
  lockedAt: string | null;
  serviceTypeIds: string[];
  serviceTypes: CustomerCloudAccountServiceTypeRefDto[];
  /** Which credential fields have a value (never the values). */
  credentialsConfigured: Record<string, boolean>;
  /** Services running in the account (subscriptions not ended). */
  activeServicesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCloudAccountListResponseDto {
  items: CustomerCloudAccountResponseDto[];
  total: number;
}

/** A provider customers can add accounts for, with its credential fields. */
export interface CustomerCloudProviderOptionDto {
  id: string;
  displayName: string;
  /** `domain`: a registrar account. */
  serviceKind: ServiceKind;
  credentialFields: ProviderEnvDefaultField[];
}

/** A service type customers can assign accounts to (has plans allowing customer cloud accounts). */
export interface CustomerCloudServiceTypeOptionDto {
  id: string;
  name: string;
  description: string | null;
  /** Providers of the service type that support customer cloud accounts. */
  providerIds: string[];
}

export interface CustomerCloudAccountOptionsResponseDto {
  providers: CustomerCloudProviderOptionDto[];
  serviceTypes: CustomerCloudServiceTypeOptionDto[];
  /** Our addresses, for registrars that only accept requests from allowed ones. */
  outboundAddresses: string[];
}

/** Account choice at order time: names only. */
export interface CustomerCloudAccountChoiceDto {
  id: string;
  name: string;
  providerId: string;
}

/** A service that runs in a cloud account (account detail page). */
export interface CustomerCloudAccountServiceDto {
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
