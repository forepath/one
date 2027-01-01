import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  MAX_NETWORK_IPS_ALLOWLIST,
  MAX_NETWORK_IPS_RETRIES,
  MAX_NETWORK_IPS_SECONDS,
  MIN_NETWORK_IPS_RETRIES,
  MIN_NETWORK_IPS_SECONDS,
  NETWORK_IPS_MODES,
  NETWORK_IPS_PROTECTION_KEYS,
  type NetworkIpsMode,
  type NetworkIpsProtectionKey,
} from '../constants/network-ips.constants';
import type { NetworkIpsStatus } from '../entities/network-manager-ips.entity';
import type { IpsBuiltinReason, NetworkIpsProtection } from '../utils/network-ips-config.utils';

// ---- responses ----

export interface NetworkIpsProtectionStateDto extends NetworkIpsProtection {
  /** The server software is installed on the host and its log can be read; null while that is unknown. */
  available: boolean | null;
}

export interface NetworkIpsBlockedAddressDto {
  address: string;
  /** Protection that blocked it, or `manual`. */
  protection: string;
  since: string | null;
  /** Null = until it is unblocked. */
  until: string | null;
}

export interface NetworkIpsStateDto {
  status: NetworkIpsStatus;
  error: string | null;
  readOnly: boolean;
  mode: NetworkIpsMode;
  protections: NetworkIpsProtectionStateDto[];
  /** Own allowlist of the service. */
  allowlist: string[];
  /** Entries that come from the preset. */
  presetAllowlist: string[];
  /** Networks that can never be blocked, with the reason. */
  builtinAllowlist: { value: string; reason: IpsBuiltinReason }[];
  /** Mode and protections come from this preset. */
  preset: { assignmentId: string; presetId: string; name: string } | null;
  /** Read from the server with this request; null while IDS / IPS is off or the server does not answer. */
  live: {
    running: boolean;
    version: string | null;
    /** Jails of an existing Fail2Ban setup (left alone). */
    foreignJails: string[];
    /** In detect-only mode these addresses are reported, not blocked. */
    blockedCount: number;
    blocked: NetworkIpsBlockedAddressDto[];
  } | null;
}

export interface NetworkIpsBlockResultDto {
  address: string;
}

// ---- requests ----

export class NetworkIpsProtectionDto {
  @IsIn([...NETWORK_IPS_PROTECTION_KEYS])
  key!: NetworkIpsProtectionKey;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_IPS_RETRIES)
  @Max(MAX_NETWORK_IPS_RETRIES)
  maxRetries?: number;

  /** Seconds in which the failures have to happen. */
  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_IPS_SECONDS)
  @Max(MAX_NETWORK_IPS_SECONDS)
  findTime?: number;

  /** Seconds an address stays blocked; -1 = until it is unblocked. */
  @IsOptional()
  @IsInt()
  @Min(-1)
  @Max(MAX_NETWORK_IPS_SECONDS)
  banTime?: number;
}

export class NetworkIpsEnableDto {
  /** `detect` only reports, `block` blocks. */
  @IsOptional()
  @IsIn([...NETWORK_IPS_MODES])
  mode?: NetworkIpsMode;
}

/** Omitted fields and protections keep their value. */
export class NetworkIpsSettingsDto {
  @IsOptional()
  @IsIn([...NETWORK_IPS_MODES])
  mode?: NetworkIpsMode;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(NETWORK_IPS_PROTECTION_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => NetworkIpsProtectionDto)
  protections?: NetworkIpsProtectionDto[];

  /** Addresses or networks that are never blocked. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_NETWORK_IPS_ALLOWLIST)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  allowlist?: string[];
}

export class NetworkIpsAddressDto {
  /** One IPv4 or IPv6 address. */
  @IsString()
  @MaxLength(64)
  address!: string;
}
