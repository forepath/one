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
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { CONFIRMATION_METHODS } from '../constants/backup-confirmation.constants';
import {
  BACKUP_HOURLY_STEPS,
  BACKUP_MAX_ENTRIES,
  BACKUP_PATH_MAX_LENGTH,
  BACKUP_PAUSE_MAX_SECONDS,
  BACKUP_PAUSE_MIN_SECONDS,
} from '../constants/backup-limits.constants';
import {
  BACKUP_FREQUENCIES,
  BACKUP_FULL_INTERVALS,
  BACKUP_MODES,
  BACKUP_RESTORE_SCOPES,
  BACKUP_RUN_STATUSES,
  BACKUP_TARGET_TYPES,
} from '../constants/backup-model.constants';
import type {
  BackupContents,
  BackupErrorCode,
  BackupFrequency,
  BackupFullInterval,
  BackupMode,
  BackupRestoreScope,
  BackupRestoreStatus,
  BackupRetention,
  BackupRunKind,
  BackupRunStatus,
  BackupRunTrigger,
  BackupSchedule,
  BackupTargetStatus,
  BackupTargetType,
} from '../types/backup-model.types';
import type { BackupRestoreSelection } from '../types/backup-records.types';
import type { BackupBrowseEntry } from '../types/backup-results.types';
import type { BackupTargetConfig } from '../types/backup-targets.types';

import { BackupWebAuthnAssertionDto } from './backup-confirmation.dto';

export class BackupTargetConfigDto implements BackupTargetConfig {
  @IsOptional() @IsString() @MaxLength(253) host?: string;
  @IsOptional() @IsInt() @Min(1) @Max(65535) port?: number;
  @IsOptional() @IsString() @MaxLength(255) username?: string;
  @IsOptional() @IsString() @MaxLength(512) path?: string;
  @IsOptional() @IsString() @MaxLength(512) endpoint?: string;
  @IsOptional() @IsString() @MaxLength(64) region?: string;
  @IsOptional() @IsString() @MaxLength(255) bucket?: string;
  @IsOptional() @IsString() @MaxLength(255) accessKeyId?: string;
  @IsOptional() @IsBoolean() pathStyle?: boolean;
  @IsOptional() @IsString() @MaxLength(1024) url?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(4096, { each: true })
  hostKeys?: string[];
  @IsOptional() @IsBoolean() implicitTls?: boolean;
}

export class BackupTargetCredentialsDto {
  @IsOptional() @IsString() @MaxLength(1024) password?: string;
  @IsOptional() @IsString() @MaxLength(16_384) privateKey?: string;
  @IsOptional() @IsString() @MaxLength(1024) passphrase?: string;
  @IsOptional() @IsString() @MaxLength(1024) secretAccessKey?: string;
}

export class CreateBackupTargetDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsIn(BACKUP_TARGET_TYPES) type!: BackupTargetType;
  @ValidateNested() @Type(() => BackupTargetConfigDto) config!: BackupTargetConfigDto;
  @ValidateNested() @Type(() => BackupTargetCredentialsDto) credentials!: BackupTargetCredentialsDto;
  /** The first target of a customer is always the default. */
  @IsOptional() @IsBoolean() isDefault?: boolean;
  /** Admins only: the customer the target is created for. */
  @IsOptional() @IsUUID() userId?: string;
}

/** Omitted credentials stay as they are. */
export class UpdateBackupTargetDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @ValidateNested() @Type(() => BackupTargetConfigDto) config?: BackupTargetConfigDto;
  @IsOptional() @ValidateNested() @Type(() => BackupTargetCredentialsDto) credentials?: BackupTargetCredentialsDto;
}

/** The service whose server tests the connection. */
export class TestBackupTargetDto {
  @IsUUID() subscriptionItemId!: string;
}

export class BackupScheduleDto implements BackupSchedule {
  @IsIn(BACKUP_FREQUENCIES) frequency!: BackupFrequency;
  @IsOptional() @IsIn(BACKUP_HOURLY_STEPS) everyHours?: number;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) time!: string;
  @IsOptional() @IsInt() @Min(1) @Max(7) weekday?: number;
  @IsOptional() @IsInt() @Min(1) @Max(28) dayOfMonth?: number;
  @IsString() @MaxLength(64) timezone!: string;
}

export class BackupContentsDto implements BackupContents {
  @IsBoolean() entireServer!: boolean;
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @IsString({ each: true })
  @MaxLength(BACKUP_PATH_MAX_LENGTH, { each: true })
  paths!: string[];
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @IsString({ each: true })
  @MaxLength(BACKUP_PATH_MAX_LENGTH, { each: true })
  excludes!: string[];
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @Matches(/^[a-z0-9][a-z0-9_-]{0,127}$/, { each: true })
  projects!: string[];
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/, { each: true })
  volumes!: string[];
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @IsUUID(undefined, { each: true })
  applications!: string[];
}

export class BackupRetentionDto implements BackupRetention {
  @IsInt() @Min(0) @Max(365) daily!: number;
  @IsInt() @Min(0) @Max(260) weekly!: number;
  @IsInt() @Min(0) @Max(120) monthly!: number;
}

export class BackupPlanInputDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsBoolean() enabled!: boolean;
  /** Null: the customer's default target. */
  @IsOptional() @IsUUID() targetId?: string | null;
  @IsIn(BACKUP_MODES) mode!: BackupMode;
  @IsIn(BACKUP_FULL_INTERVALS) fullInterval!: BackupFullInterval;
  @ValidateNested() @Type(() => BackupScheduleDto) schedule!: BackupScheduleDto;
  @ValidateNested() @Type(() => BackupContentsDto) contents!: BackupContentsDto;
  @ValidateNested() @Type(() => BackupRetentionDto) retention!: BackupRetentionDto;
  @IsBoolean() stopContainers!: boolean;
  /** Not together with `stopContainers`. Omitted: stays as it is. */
  @IsOptional() @IsBoolean() pauseContainers?: boolean;
  @IsOptional() @IsInt() @Min(BACKUP_PAUSE_MIN_SECONDS) @Max(BACKUP_PAUSE_MAX_SECONDS) maxPauseSeconds?: number;
}

export class BackupListQueryDto {
  /** Service or plan name. */
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() subscriptionItemId?: string;
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsIn(BACKUP_RUN_STATUSES) status?: BackupRunStatus;
  /** Admins only: backups of one customer. */
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

export class BackupRestoreQueryDto {
  @IsOptional() @IsUUID() subscriptionItemId?: string;
  /** Admins only: restores of one customer. */
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

/** Admins only: rows of one customer. */
export class BackupUserQueryDto {
  @IsOptional() @IsUUID() userId?: string;
}

export class BackupBrowseQueryDto {
  @IsOptional() @IsString() @MaxLength(4096) path?: string;
  /** Service whose server reads the backup (default: the backed-up one). */
  @IsOptional() @IsUUID() viaItemId?: string;
}

export class DeleteBackupQueryDto {
  /** Only forget the backup here; its data stays on the target (needed when no server can reach it anymore). */
  @IsOptional() @IsIn(['true', 'false']) keepData?: 'true' | 'false';
}

export class CreateBackupRestoreDto {
  /** Destination service (the backed-up one or another one of the same customer). */
  @IsUUID() subscriptionItemId!: string;
  @IsIn(BACKUP_RESTORE_SCOPES) scope!: BackupRestoreScope;
  @IsArray()
  @ArrayMaxSize(BACKUP_MAX_ENTRIES)
  @IsString({ each: true })
  @MaxLength(4096, { each: true })
  entries!: string[];
  @IsOptional() @IsString() @MaxLength(BACKUP_PATH_MAX_LENGTH) folder?: string | null;
  @IsOptional() @IsBoolean() importDatabases?: boolean;
  @IsOptional() @IsBoolean() overwrite?: boolean;
  /** Back up what gets overwritten first (default true). */
  @IsOptional() @IsBoolean() safetyBackup?: boolean;
}

/** Confirmation with the account password and, when the account has one, the second factor. */
export class BackupRecoveryKitRequestDto {
  @IsOptional() @IsString() @MaxLength(512) currentPassword?: string;
  @IsOptional() @IsString() @MaxLength(32) code?: string;
  @IsOptional() @IsIn(CONFIRMATION_METHODS) method?: (typeof CONFIRMATION_METHODS)[number];
  @IsOptional() @ValidateNested() @Type(() => BackupWebAuthnAssertionDto) webauthn?: BackupWebAuthnAssertionDto;
}

export interface BackupTargetDto {
  id: string;
  userId: string;
  name: string;
  type: BackupTargetType;
  config: BackupTargetConfig;
  /** Which secrets are stored (never their values). */
  storedCredentials: string[];
  /** Login data or contents travel unencrypted. */
  unencrypted: boolean;
  /** SHA-256 fingerprints of the pinned SFTP host keys. */
  hostKeyFingerprints: string[];
  isDefault: boolean;
  status: BackupTargetStatus;
  lastVerifiedAt: string | null;
  lastError: BackupErrorCode | null;
  planCount: number;
  backupCount: number;
  createdAt: string;
}

export type BackupPlanState = 'ok' | 'waiting_target' | 'disabled' | 'never_run' | 'failed' | 'overdue' | 'running';

export interface BackupPlanDto {
  id: string;
  subscriptionId: string;
  subscriptionItemId: string;
  name: string;
  enabled: boolean;
  targetId: string | null;
  /** The target backups go to now (null: none available). */
  effectiveTargetId: string | null;
  effectiveTargetName: string | null;
  mode: BackupMode;
  fullInterval: BackupFullInterval;
  schedule: BackupSchedule;
  contents: BackupContents;
  retention: BackupRetention;
  stopContainers: boolean;
  pauseContainers: boolean;
  maxPauseSeconds: number;
  state: BackupPlanState;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: BackupErrorCode | null;
}

export interface BackupServiceOverviewDto {
  /** Customer of the service (admins pick from their targets). */
  userId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  hasTarget: boolean;
  toolsStatus: 'installing' | 'ready' | 'failed' | 'unknown';
  containerManager: boolean;
  applicationStore: boolean;
  suspended: boolean;
  plans: BackupPlanDto[];
}

export interface BackupContentOptionsDto {
  /** Null: Docker or the Container Manager is not available. */
  projects: Array<{ name: string; owner: string | null; running: boolean }> | null;
  volumes: Array<{ name: string; inUse: boolean }> | null;
  applications: Array<{ id: string; name: string; project: string }> | null;
}

export interface BackupRunDto {
  id: string;
  userId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  /** False: the service ended; the backup can be restored to another service. */
  serviceAvailable: boolean;
  planId: string | null;
  planName: string | null;
  targetId: string | null;
  targetName: string | null;
  kind: BackupRunKind;
  trigger: BackupRunTrigger;
  mode: BackupMode;
  status: BackupRunStatus;
  contents: BackupContents;
  filesTotal: number | null;
  bytesTotal: number | null;
  bytesAdded: number | null;
  progress: number | null;
  warnings: string[];
  error: BackupErrorCode | null;
  deleting: boolean;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface BackupRunDetailDto extends BackupRunDto {
  log: string | null;
  system: { id: string | null; version: string | null; arch: string | null } | null;
  containersStopped: boolean;
  /** How long containers were paused for the copy (null: not at all). */
  pausedSeconds: number | null;
  projects: Array<{ name: string; volumes: string[] }>;
  volumes: string[];
  /** Readable names of locked swarm volumes, by volume name. */
  volumeLabels: Record<string, string>;
  looseContainers: string[];
  dumps: Array<{ id: string; engine: string; container: string | null; project: string | null; file: string }>;
}

export interface BackupRunListDto {
  items: BackupRunDto[];
  total: number;
}

export interface BackupBrowseDto {
  path: string;
  entries: BackupBrowseEntry[];
  truncated: boolean;
}

export interface BackupRestoreDto {
  id: string;
  userId: string;
  runId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  sourceServiceName: string | null;
  selection: BackupRestoreSelection;
  safetyRunId: string | null;
  status: BackupRestoreStatus;
  warnings: string[];
  error: BackupErrorCode | null;
  log: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface BackupRestoreListDto {
  items: BackupRestoreDto[];
  total: number;
}

export interface BackupServiceRowDto {
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
}

/** Everything needed to open the backups without Decabill, except the login of the target. */
export interface BackupRecoveryKitDto {
  serviceName: string;
  subscriptionItemId: string;
  createdAt: string;
  resticVersion: string;
  sets: Array<{
    targetName: string;
    targetType: BackupTargetType;
    config: BackupTargetConfig;
    folder: string;
    password: string;
    createdAt: string;
  }>;
}
