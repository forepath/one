import {
  DNS_LABEL_MODES,
  DNS_ZONE_KINDS,
  type DnsLabelMode,
  type DnsZoneKind,
} from '@forepath/decabill/backend/util-contributor-host';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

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
