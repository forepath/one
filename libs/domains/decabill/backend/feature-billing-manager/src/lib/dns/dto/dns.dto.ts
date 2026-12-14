import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  DNS_GRANT_ACCESS_MODES,
  DNS_LABEL_MODES,
  DNS_RECORD_CONTENT_MAX_LENGTH,
  DNS_RECORD_TTL_MAX,
  DNS_ZONE_KINDS,
  type DnsGrantAccess,
  type DnsLabelMode,
  type DnsZoneKind,
} from '../constants/dns.constants';

/** Admin: create a zone (adopt an existing provider zone, look it up by name or create it at the provider). */
export class CreateDnsZoneDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(253)
  name!: string;

  @IsIn(DNS_ZONE_KINDS)
  kind!: DnsZoneKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  providerZoneRef?: string;

  @IsOptional()
  @IsBoolean()
  createAtProvider?: boolean;

  @IsOptional()
  @IsBoolean()
  isServiceHostnameZone?: boolean;

  @IsOptional()
  @IsBoolean()
  allowCustomerSubdomains?: boolean;

  @IsOptional()
  @IsUUID('4')
  ownerUserId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateDnsZoneDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  providerZoneRef?: string;

  @IsOptional()
  @IsBoolean()
  isServiceHostnameZone?: boolean;

  @IsOptional()
  @IsBoolean()
  allowCustomerSubdomains?: boolean;

  @IsOptional()
  @IsUUID('4')
  ownerUserId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class DnsZonePlanOfferDto {
  @IsUUID('4')
  planId!: string;

  @IsIn(DNS_LABEL_MODES)
  labelMode!: DnsLabelMode;
}

export class SetDnsZonePlanOffersDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => DnsZonePlanOfferDto)
  offers!: DnsZonePlanOfferDto[];
}

/** One zone a plan offers (plan settings: the way back of {@link DnsZonePlanOfferDto}). */
export class DnsPlanZoneOfferDto {
  @IsUUID('4')
  zoneId!: string;

  @IsIn(DNS_LABEL_MODES)
  labelMode!: DnsLabelMode;
}

export class SetDnsPlanZoneOffersDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => DnsPlanZoneOfferDto)
  offers!: DnsPlanZoneOfferDto[];
}

/** Customer: claim a subdomain of a plan-offered zone (`label` omitted or `generate`: generated). */
export class ClaimDnsSubdomainDto {
  @IsUUID('4')
  zoneId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  label?: string | null;

  @IsOptional()
  @IsBoolean()
  generate?: boolean;
}

/** Customer: generate a free label of a plan-offered zone and hold it (nothing is created yet). */
export class SuggestDnsSubdomainDto {
  @IsUUID('4')
  zoneId!: string;
}

/** Customer: add an own domain (self-service customer zone). */
export class AddDnsCustomerZoneDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(253)
  name!: string;
}

/** Admin: grant a zone / subdomain to a service. */
export class CreateDnsGrantDto {
  @IsUUID('4')
  zoneId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  label?: string | null;

  @IsOptional()
  @IsIn(DNS_GRANT_ACCESS_MODES)
  access?: DnsGrantAccess;
}

export class UpdateDnsGrantDto {
  @IsIn(DNS_GRANT_ACCESS_MODES)
  access!: DnsGrantAccess;
}

export class DnsRecordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  type!: string;

  /** Relative (`www`, `@`) or absolute within the grant root. */
  @IsOptional()
  @IsString()
  @MaxLength(253)
  name?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(DNS_RECORD_CONTENT_MAX_LENGTH)
  content!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(DNS_RECORD_TTL_MAX)
  ttl?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  priority?: number | null;

  @IsOptional()
  @IsBoolean()
  proxied?: boolean;
}
