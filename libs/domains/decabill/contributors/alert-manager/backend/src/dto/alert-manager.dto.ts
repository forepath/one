import {
  ALERT_SEVERITIES,
  type AlertCondition,
  type AlertDatasetRef,
  type AlertSeverity,
} from '@forepath/decabill/backend/util-contributor-host';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  ALERT_CREATABLE_CHANNEL_KINDS,
  ALERT_INCIDENT_STATUSES,
  ALERT_MAX_CHANNELS_PER_RULE,
  ALERT_MUTE_MAX_MINUTES,
  ALERT_NAME_MAX_LENGTH,
  ALERT_REMINDER_MINUTES,
} from '../constants/alert-manager.constants';
import type {
  AlertChannelKind,
  AlertCreatableChannelKind,
  AlertDeliveryError,
  AlertDeliveryStatus,
  AlertEndReason,
  AlertIncidentStatus,
  AlertMessageKind,
  AlertRuleOrigin,
  AlertRuleState,
} from '../types/alert-manager.types';

export class CreateAlertChannelDto {
  @IsIn(ALERT_CREATABLE_CHANNEL_KINDS) kind!: AlertCreatableChannelKind;
  @IsString() @IsNotEmpty() @MaxLength(ALERT_NAME_MAX_LENGTH) name!: string;
  @IsOptional() @IsString() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(2048) url?: string;
  @IsOptional() @IsBoolean() sendResolved?: boolean;
  /** Admins only: the customer the channel is created for. */
  @IsOptional() @IsUUID() userId?: string;
}

/** Omitted values stay as they are; a changed email address has to be confirmed again. */
export class UpdateAlertChannelDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(ALERT_NAME_MAX_LENGTH) name?: string;
  @IsOptional() @IsString() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(2048) url?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() sendResolved?: boolean;
}

export class ConfirmAlertChannelDto {
  @IsString() @Matches(/^[A-Za-z0-9-]{4,16}$/) code!: string;
}

export interface AlertChannelDto {
  id: string;
  userId: string;
  kind: AlertChannelKind;
  name: string;
  /** Email address, or only the host of a URL. */
  address: string | null;
  isDefault: boolean;
  enabled: boolean;
  sendResolved: boolean;
  confirmed: boolean;
  lastStatus: AlertDeliveryStatus | null;
  lastError: AlertDeliveryError | null;
  lastSentAt: string | null;
  /** No alerts are sent until then because several messages in a row failed. */
  pausedUntil: string | null;
  createdAt: string;
  /** Webhooks: only in the answer that created it. */
  signingSecret?: string;
}

export class AlertRuleInputDto {
  @IsString() @IsNotEmpty() @MaxLength(ALERT_NAME_MAX_LENGTH) name!: string;
  @IsIn(ALERT_SEVERITIES) severity!: AlertSeverity;
  /** Checked field by field in the service. */
  @IsObject() condition!: Record<string, unknown>;
  /** Null: the default channel; empty: no message, only the notification in the console. */
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsArray()
  @ArrayMaxSize(ALERT_MAX_CHANNELS_PER_RULE)
  @IsUUID(undefined, { each: true })
  channelIds?: string[] | null;
  @IsOptional() @IsIn(ALERT_REMINDER_MINUTES) reminderMinutes?: number | null;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class AlertPresetRuleInputDto extends AlertRuleInputDto {
  /** Id of an existing rule of the preset; missing for a new one. */
  @IsOptional() @IsUUID() id?: string;
}

export class AlertPresetInputDto {
  @IsString() @IsNotEmpty() @MaxLength(ALERT_NAME_MAX_LENGTH) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string | null;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AlertPresetRuleInputDto)
  rules!: AlertPresetRuleInputDto[];
  /** Admins only, when creating: the owner. Missing: provided to every customer. */
  @IsOptional() @IsUUID() userId?: string;
}

export class SetAlertEnabledDto {
  @IsBoolean() enabled!: boolean;
}

export class MuteAlertDto {
  /** Null ends the mute. */
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(5)
  @Max(ALERT_MUTE_MAX_MINUTES)
  minutes!: number | null;
}

export class AssignAlertPresetServicesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  itemIds!: string[];
}

export class RemoveAlertPresetQueryDto {
  /** `false` deletes the preset's rules on the service; by default they stay as own rules. */
  @IsOptional() @IsIn(['true', 'false']) keepRules?: 'true' | 'false';
}

export class AlertOwnerQueryDto {
  @IsOptional() @IsUUID() userId?: string;
}

export class AlertIncidentQueryDto {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() itemId?: string;
  @IsOptional() @IsIn(ALERT_INCIDENT_STATUSES) status?: AlertIncidentStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export interface AlertRuleDto {
  id: string;
  origin: AlertRuleOrigin;
  /** Predefined rules: name of the add-on or provider; rules of presets: name of the preset. */
  originName: string | null;
  presetId: string | null;
  name: string;
  nameDe: string | null;
  severity: AlertSeverity;
  condition: AlertCondition;
  unit: string | null;
  channelIds: string[] | null;
  reminderMinutes: number | null;
  enabled: boolean;
  enabledOverride: boolean;
  mutedUntil: string | null;
  state: AlertRuleState;
  lastValue: number | null;
  lastEvaluatedAt: string | null;
}

export interface AlertServicePresetDto {
  presetId: string;
  name: string;
  provided: boolean;
  /** The preset changed and the service has rules switched on or off on its own: confirm to update. */
  updateAvailable: boolean;
  overrides: number;
}

export interface AlertServiceOverviewDto {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  suspended: boolean;
  rules: AlertRuleDto[];
  presets: AlertServicePresetDto[];
  channels: AlertChannelDto[];
  /** Presets that can be added. */
  availablePresets: Array<{ id: string; name: string; provided: boolean }>;
  /** Where CPU, memory, disk and load come from; null without values so far. */
  hostMetrics: { source: 'node-agent' | 'collected'; lastCollectedAt: string } | null;
  maxRules: number;
}

export interface AlertDatasetDto {
  ref: AlertDatasetRef;
  label: string;
  /** Monitoring source, container or meter group. */
  group: string | null;
  unit: string | null;
  current: number | null;
}

/** What the Monitoring charts and usage meters draw. */
export interface AlertThresholdDto {
  ruleId: string;
  name: string;
  nameDe: string | null;
  severity: AlertSeverity;
  dataset: AlertDatasetRef;
  threshold: number;
}

export interface AlertPresetServiceDto {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  userId: string;
  updateAvailable: boolean;
  overrides: number;
}

export interface AlertPresetRuleDto {
  id: string;
  name: string;
  severity: AlertSeverity;
  condition: AlertCondition;
  channelIds: string[] | null;
  reminderMinutes: number | null;
  enabled: boolean;
}

export interface AlertPresetDto {
  id: string;
  /** Null: provided to every customer. */
  userId: string | null;
  provided: boolean;
  editable: boolean;
  name: string;
  description: string | null;
  rules: AlertPresetRuleDto[];
  services: AlertPresetServiceDto[];
  updatedAt: string;
}

export interface AlertServiceRowDto {
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  userId: string;
  suspended: boolean;
}

export interface AlertIncidentDto {
  id: string;
  userId: string;
  subscriptionId: string;
  itemId: string;
  serviceName: string;
  ruleId: string | null;
  ruleName: string;
  ruleNameDe: string | null;
  severity: AlertSeverity;
  status: AlertIncidentStatus;
  value: number | null;
  threshold: number | null;
  unit: string | null;
  startedAt: string;
  resolvedAt: string | null;
  endReason: AlertEndReason | null;
  messages: Array<{
    channelId: string;
    kind: AlertMessageKind;
    status: AlertDeliveryStatus;
    error: AlertDeliveryError | null;
    createdAt: string;
  }>;
}

export interface AlertIncidentListDto {
  items: AlertIncidentDto[];
  total: number;
}
