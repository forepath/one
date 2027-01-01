import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import {
  MAX_NETWORK_PRESET_ASSIGN,
  MAX_NETWORK_PRESET_DESCRIPTION_LENGTH,
  MAX_NETWORK_PRESET_NAME_LENGTH,
  MAX_NETWORK_PRESET_RULES,
  NETWORK_PRESET_KINDS,
  type NetworkPresetIssue,
  type NetworkPresetKind,
  type NetworkPresetState,
} from '../constants/network-presets.constants';
import type { NetworkPresetRolloutState } from '../entities/network-manager-preset.entity';
import type { NetworkIpsConfig } from '../utils/network-ips-config.utils';

import { NetworkIpsSettingsDto } from './network-ips.dto';
import { NetworkFirewallRuleCreateDto } from './network-manager.dto';

// ---- responses ----

export interface NetworkPresetRuleDto {
  id: string;
  /** Rules can be prepared switched off; single services can switch them on. */
  enabled: boolean;
  action: 'allow' | 'deny' | 'reject';
  protocol: 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';
  port: string | null;
  source: string | null;
  destination: string | null;
  inInterface: string | null;
  family: 'ipv4' | 'ipv6' | 'both';
  comment: string | null;
}

export interface NetworkPresetDto {
  id: string;
  kind: NetworkPresetKind;
  /** Null: provided to every customer. */
  userId: string | null;
  provided: boolean;
  /** Provided presets are read-only for customers. */
  readOnly: boolean;
  name: string;
  description: string;
  version: number;
  /** Firewall presets only. */
  rules: NetworkPresetRuleDto[] | null;
  /** IDS / IPS presets only. */
  ips: NetworkIpsConfig | null;
  /** Of the services counted below; `halted`: stopped at a failed service of the same customer until it is resumed. */
  rolloutState: NetworkPresetRolloutState | 'halted';
  /** Services with this preset by state (customers: their own services). */
  assignmentCounts: Record<NetworkPresetState, number>;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkPresetAssignmentDto {
  id: string;
  presetId: string;
  presetName: string;
  kind: NetworkPresetKind;
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  state: NetworkPresetState;
  overrides: Record<string, boolean>;
  /** Rules or protections without effect on this server. */
  issues: NetworkPresetIssue[];
  error: string | null;
  appliedVersion: number | null;
  appliedAt: string | null;
}

export interface NetworkPresetDetailDto extends NetworkPresetDto {
  assignments: NetworkPresetAssignmentDto[];
}

/** Preset on one service with its content there (the version the server has, not the newest one). */
export interface NetworkServicePresetDto extends NetworkPresetAssignmentDto {
  provided: boolean;
  version: number;
  rules: NetworkPresetRuleDto[] | null;
  ips: NetworkIpsConfig | null;
}

export interface NetworkServicePresetsDto {
  assigned: NetworkServicePresetDto[];
  /** Presets that can still be added to this service. */
  available: { id: string; kind: NetworkPresetKind; name: string; description: string; provided: boolean }[];
}

/** A service presets can be assigned to. */
export interface NetworkPresetServiceDto {
  subscriptionId: string;
  itemId: string;
  name: string;
  subscriptionNumber: string | null;
  presetIds: string[];
}

export interface NetworkPresetAssignResultDto {
  /** Services that got the preset; the rollout runs in the background. */
  assigned: number;
  /** Services left out: they have the preset, or another IDS / IPS preset. */
  skipped: number;
}

// ---- requests ----

export class NetworkPresetRuleInputDto extends NetworkFirewallRuleCreateDto {
  /** Id of an existing rule of the preset; new rules have none. */
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class NetworkPresetListQueryDto {
  @IsIn([...NETWORK_PRESET_KINDS])
  kind!: NetworkPresetKind;
}

export class NetworkPresetServicesQueryDto {
  /** Admins: the customer. */
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}

export class CreateNetworkPresetDto {
  @IsIn([...NETWORK_PRESET_KINDS])
  kind!: NetworkPresetKind;

  @IsString()
  @MinLength(1)
  @MaxLength(MAX_NETWORK_PRESET_NAME_LENGTH)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_NETWORK_PRESET_DESCRIPTION_LENGTH)
  description?: string;

  /** Firewall presets: the rules in their order. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_NETWORK_PRESET_RULES)
  @ValidateNested({ each: true })
  @Type(() => NetworkPresetRuleInputDto)
  rules?: NetworkPresetRuleInputDto[];

  /** IDS / IPS presets: the settings. */
  @IsOptional()
  @ValidateNested()
  @Type(() => NetworkIpsSettingsDto)
  ips?: NetworkIpsSettingsDto;
}

/** Admins may create a preset for one customer; without `userId` it is provided to every customer. */
export class AdminCreateNetworkPresetDto extends CreateNetworkPresetDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}

/** Omitted fields keep their value; `rules` replaces all rules. */
export class UpdateNetworkPresetDto {
  /** Version the change is based on (409 when the preset changed meanwhile). */
  @IsInt()
  @Min(1)
  version!: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_NETWORK_PRESET_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_NETWORK_PRESET_DESCRIPTION_LENGTH)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_NETWORK_PRESET_RULES)
  @ValidateNested({ each: true })
  @Type(() => NetworkPresetRuleInputDto)
  rules?: NetworkPresetRuleInputDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => NetworkIpsSettingsDto)
  ips?: NetworkIpsSettingsDto;
}

export class NetworkPresetServiceRefDto {
  @IsUUID('4')
  subscriptionId!: string;

  @IsUUID('4')
  itemId!: string;
}

export class AssignNetworkPresetDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NETWORK_PRESET_ASSIGN)
  @ValidateNested({ each: true })
  @Type(() => NetworkPresetServiceRefDto)
  services!: NetworkPresetServiceRefDto[];
}

export class AssignServicePresetDto {
  @IsUUID('4')
  presetId!: string;
}

export class NetworkPresetOverridesDto {
  /** Rule id or protection key → on or off for this service only (replaces the current overrides). */
  @IsObject()
  overrides!: Record<string, boolean>;
}
