import {
  BACKUP_ERROR_CODES,
  BACKUP_FREQUENCIES,
  BACKUP_FULL_INTERVALS,
  BACKUP_MODES,
  BACKUP_RESTORE_SCOPES,
  BACKUP_RESTORE_STATUSES,
  BACKUP_RUN_KINDS,
  BACKUP_RUN_STATUSES,
  BACKUP_RUN_TRIGGERS,
  BACKUP_TARGET_STATUSES,
  BACKUP_TARGET_TYPES,
} from '../constants/backup-model.constants';

export type BackupTargetType = (typeof BACKUP_TARGET_TYPES)[number];

export type BackupTargetStatus = (typeof BACKUP_TARGET_STATUSES)[number];

export type BackupMode = (typeof BACKUP_MODES)[number];

export type BackupFullInterval = (typeof BACKUP_FULL_INTERVALS)[number];

export type BackupFrequency = (typeof BACKUP_FREQUENCIES)[number];

export type BackupRunKind = (typeof BACKUP_RUN_KINDS)[number];

export type BackupRunTrigger = (typeof BACKUP_RUN_TRIGGERS)[number];

export type BackupRunStatus = (typeof BACKUP_RUN_STATUSES)[number];

export type BackupRestoreStatus = (typeof BACKUP_RESTORE_STATUSES)[number];

export type BackupRestoreScope = (typeof BACKUP_RESTORE_SCOPES)[number];

export type BackupErrorCode = (typeof BACKUP_ERROR_CODES)[number];

export interface BackupSchedule {
  frequency: BackupFrequency;
  /** `hourly`: every n hours (1, 2, 3, 4, 6, 8, 12). */
  everyHours?: number;
  /** `HH:MM` in the plan's time zone (`hourly`: only the minute counts). */
  time: string;
  /** `weekly`: 1 (Monday) to 7 (Sunday). */
  weekday?: number;
  /** `monthly`: 1 to 28. */
  dayOfMonth?: number;
  timezone: string;
}

export interface BackupContents {
  /** Everything on the server (folders, projects, volumes and applications are then ignored). */
  entireServer: boolean;
  paths: string[];
  excludes: string[];
  projects: string[];
  volumes: string[];
  /** Installation ids of the Application Store. */
  applications: string[];
}

export interface BackupRetention {
  daily: number;
  weekly: number;
  monthly: number;
}

export type BackupToolsStatus = 'installing' | 'ready' | 'failed' | 'unknown';
