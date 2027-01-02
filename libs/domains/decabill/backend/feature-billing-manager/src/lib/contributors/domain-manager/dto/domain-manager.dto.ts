import type {
  RegistrarAvailability,
  RegistrarCapabilities,
  RegistrarContactField,
  RegistrarContactType,
  RegistrarDsRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { LOGIN_2FA_METHODS, WebAuthnAssertionDto } from '@forepath/identity/backend';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  DOMAIN_STATUSES,
  MAX_DOMAIN_CHECKS,
  MAX_DOMAIN_NAMESERVERS,
  type DomainAction,
  type DomainNameserverMode,
  type DomainOperationKind,
  type DomainOperationStatus,
  type DomainStatus,
  type DomainZoneState,
} from '../constants/domain-manager.constants';

export class DomainContactInputDto {
  /** Name in lists; default: the organization or the person. */
  @IsOptional() @IsString() @MaxLength(100) label?: string;
  @IsIn(['person', 'organization']) type!: RegistrarContactType;
  @IsOptional() @IsString() @MaxLength(150) organization?: string | null;
  @IsString() @IsNotEmpty() @MaxLength(80) firstName!: string;
  @IsString() @IsNotEmpty() @MaxLength(80) lastName!: string;
  @IsString() @IsNotEmpty() @MaxLength(150) street!: string;
  @IsString() @IsNotEmpty() @MaxLength(20) postalCode!: string;
  @IsString() @IsNotEmpty() @MaxLength(100) city!: string;
  @IsOptional() @IsString() @MaxLength(100) state?: string | null;
  @Matches(/^[A-Za-z]{2}$/, { message: 'countryCode must be a two-letter country code' }) countryCode!: string;
  @Matches(/^\+[1-9]\d{5,14}$/, { message: 'phone must be in international format, e.g. +4930123456' }) phone!: string;
  @IsEmail() @MaxLength(254) email!: string;
  /** Fields single TLDs ask for (see the TLD list). */
  @IsOptional() @IsObject() extra?: Record<string, string>;
}

export class DomainListQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(DOMAIN_STATUSES) status?: DomainStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export class DomainCheckDto {
  @IsUUID() planId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_DOMAIN_CHECKS)
  @IsString({ each: true })
  @MaxLength(253, { each: true })
  names!: string[];
  /** Own registrar account the domain is ordered with. */
  @IsOptional() @IsUUID() customerCloudAccountId?: string;
}

export class DomainNameserversDto {
  /** `zone`: the DNS zone managed here; `external`: the given nameservers. */
  @IsIn(['zone', 'external']) mode!: DomainNameserverMode;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DOMAIN_NAMESERVERS)
  @IsString({ each: true })
  @MaxLength(253, { each: true })
  nameservers?: string[];
}

export class DomainSwitchDto {
  @IsBoolean() enabled!: boolean;
}

export class DomainDsRecordDto {
  @IsInt() @Min(0) @Max(65535) keyTag!: number;
  @IsInt() @Min(1) @Max(255) algorithm!: number;
  @IsInt() @Min(1) @Max(255) digestType!: number;
  @Matches(/^[0-9a-fA-F]{40,128}$/, { message: 'digest must be hexadecimal' }) digest!: string;
  /** Public key (base64) of the key signing key: registries like .de ask for it instead of the digest. */
  @IsOptional()
  @MaxLength(4096)
  @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: 'publicKey must be base64' })
  publicKey?: string;
}

export class DomainDnssecDto {
  @IsBoolean() enabled!: boolean;
  /** Only for external nameservers: the keys of the zone there. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => DomainDsRecordDto)
  dsRecords?: DomainDsRecordDto[];
}

export class DomainContactsDto {
  @IsUUID() ownerContactId!: string;
  @IsOptional() @IsUUID() adminContactId?: string | null;
  @IsOptional() @IsUUID() techContactId?: string | null;
  @IsOptional() @IsUUID() billingContactId?: string | null;
}

export class DomainRetryDto {
  /** New transfer code. */
  @IsOptional() @IsString() @MaxLength(255) authCode?: string;
  @IsOptional() @IsUUID() ownerContactId?: string;
}

export class DomainAuthCodeDto {
  @IsOptional() @IsString() @MaxLength(512) currentPassword?: string;
  @IsOptional() @IsString() @MaxLength(32) code?: string;
  @IsOptional() @IsIn(LOGIN_2FA_METHODS) method?: (typeof LOGIN_2FA_METHODS)[number];
  @IsOptional() @ValidateNested() @Type(() => WebAuthnAssertionDto) webauthn?: WebAuthnAssertionDto;
}

export interface DomainContactView {
  id: string;
  userId: string;
  /** Administrators only. */
  ownerEmail?: string | null;
  label: string;
  type: RegistrarContactType;
  organization: string | null;
  firstName: string;
  lastName: string;
  street: string;
  postalCode: string;
  city: string;
  state: string | null;
  countryCode: string;
  phone: string;
  email: string;
  extra: Record<string, string>;
  /** Domains using it: it cannot be deleted then. */
  domainCount: number;
  createdAt: string;
}

export interface DomainView {
  id: string;
  userId: string;
  /** Administrators only. */
  ownerEmail?: string | null;
  subscriptionId: string;
  subscriptionItemId: string;
  name: string;
  /** With special characters instead of punycode. */
  displayName: string;
  tld: string;
  action: DomainAction;
  status: DomainStatus;
  errorCode: string | null;
  registrar: { id: string; name: string };
  /** The domain is in the customer's own registrar account. */
  ownAccount: boolean;
  expiresAt: string | null;
  /** Planned renewal; null: the domain is not renewed. */
  renewsAt: string | null;
  contractEndedAt: string | null;
  suspended: boolean;
  nameserverMode: DomainNameserverMode;
  nameservers: string[];
  zone: { id: string | null; state: DomainZoneState; nameservers: string[] };
  transferLock: boolean | null;
  privacy: boolean | null;
  dnssec: { enabled: boolean; dsRecords: RegistrarDsRecord[] };
  contacts: { owner: string | null; admin: string | null; tech: string | null; billing: string | null };
  ownerVerificationPending: boolean;
  /** What can be changed for this domain right now. */
  capabilities: Omit<RegistrarCapabilities, 'register' | 'transferIn' | 'renewal'> & {
    retry: boolean;
    renew: boolean;
    resendVerification: boolean;
  };
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface DomainOperationView {
  id: string;
  kind: DomainOperationKind;
  status: DomainOperationStatus;
  errorCode: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface DomainListView {
  items: DomainView[];
  total: number;
}

/** Net prices in EUR at the registrar never leave the API; orders are priced with the price preview. */
export interface DomainTldView {
  tld: string;
  registrars: Array<{
    id: string;
    name: string;
    capabilities: RegistrarCapabilities;
    contactFields: readonly RegistrarContactField[];
  }>;
}

export interface DomainCheckView {
  name: string;
  displayName: string;
  /** `unsupported`: the plan does not offer the TLD. */
  availability: RegistrarAvailability | 'unsupported';
  /** Registrar the domain would be ordered at. */
  registrar: { id: string; name: string } | null;
}

export interface DomainPlanView {
  id: string;
  name: string;
}
