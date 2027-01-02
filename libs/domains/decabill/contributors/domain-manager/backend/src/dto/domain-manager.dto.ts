import type { RegistrarContactType } from '@forepath/decabill/backend/util-contributor-host';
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

import { DOMAIN_STATUSES, MAX_DOMAIN_CHECKS, MAX_DOMAIN_NAMESERVERS } from '../constants/domain-manager.constants';
import type { DomainNameserverMode, DomainStatus } from '../types/domain-manager.types';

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
