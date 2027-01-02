import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID } from 'class-validator';

import {
  BACKUP_ERROR_CODES,
  BACKUP_MODES,
  BACKUP_RESTORE_SCOPES,
  BACKUP_RESTORE_STATUSES,
  BACKUP_RUN_KINDS,
  BACKUP_RUN_STATUSES,
} from '../constants/backup-model.constants';
import type {
  BackupErrorCode,
  BackupMode,
  BackupRestoreScope,
  BackupRestoreStatus,
  BackupRunKind,
  BackupRunStatus,
} from '../types/backup-model.types';

/** The service that an event is about. */
export class BackupTargetMissingPayload {
  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsString()
  serviceName!: string;
}

/** A finished backup: names, sizes and codes only, never paths, credentials or output of the server. */
export class BackupPayload extends BackupTargetMissingPayload {
  @IsUUID()
  backupId!: string;

  /** Missing when the plan is gone, and for the backup before a restore. */
  @IsOptional()
  @IsUUID()
  planId?: string | null;

  @IsOptional()
  @IsString()
  planName?: string | null;

  @IsOptional()
  @IsString()
  targetName?: string | null;

  @IsIn(BACKUP_RUN_KINDS)
  kind!: BackupRunKind;

  @IsIn(BACKUP_MODES)
  mode!: BackupMode;

  @IsIn(BACKUP_RUN_STATUSES)
  status!: BackupRunStatus;

  @IsOptional()
  @IsInt()
  bytesTotal?: number | null;

  @IsOptional()
  @IsInt()
  bytesAdded?: number | null;

  @IsOptional()
  @IsIn(BACKUP_ERROR_CODES)
  errorCode?: BackupErrorCode | null;
}

/** A plan without a backup for longer than planned. */
export class BackupOverduePayload extends BackupTargetMissingPayload {
  @IsUUID()
  planId!: string;

  @IsString()
  planName!: string;

  /** Missing when the plan never had one. */
  @IsOptional()
  @IsISO8601()
  lastSuccessAt?: string | null;
}

export class BackupRestorePayload extends BackupTargetMissingPayload {
  @IsUUID()
  restoreId!: string;

  @IsUUID()
  backupId!: string;

  @IsIn(BACKUP_RESTORE_SCOPES)
  scope!: BackupRestoreScope;

  @IsIn(BACKUP_RESTORE_STATUSES)
  status!: BackupRestoreStatus;

  @IsOptional()
  @IsIn(BACKUP_ERROR_CODES)
  errorCode?: BackupErrorCode | null;
}
