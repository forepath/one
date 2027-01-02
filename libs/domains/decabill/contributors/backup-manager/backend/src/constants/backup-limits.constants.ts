import type { BackupRetention } from '../types/backup-model.types';

export const DEFAULT_BACKUP_RETENTION: BackupRetention = { daily: 7, weekly: 4, monthly: 3 };

export const BACKUP_HOURLY_STEPS = [1, 2, 3, 4, 6, 8, 12] as const;

export const BACKUP_DEFAULT_PLAN_NAME = 'Nightly';

/** Longest pause of containers for a consistent copy (seconds). */
export const BACKUP_PAUSE_MIN_SECONDS = 5;

export const BACKUP_PAUSE_MAX_SECONDS = 300;

export const BACKUP_PAUSE_DEFAULT_SECONDS = 60;

export const BACKUP_MAX_TARGETS_PER_CUSTOMER = 50;

export const BACKUP_MAX_PLANS_PER_SERVICE = 20;

export const BACKUP_MAX_ENTRIES = 64;

export const BACKUP_PATH_MAX_LENGTH = 1024;
/** Entries of a folder that are shown. */
export const BACKUP_BROWSE_LIMIT = 1000;
export const BACKUP_DEFAULT_PAGE = 50;
/** People wait for these: the test of a target and a look into a backup. */
export const BACKUP_TARGET_TIMEOUT_MS = 100_000;
