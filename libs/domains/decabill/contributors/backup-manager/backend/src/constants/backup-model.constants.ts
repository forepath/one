import type { BackupErrorCode } from '../types/backup-model.types';

export const BACKUP_TARGET_TYPES = ['s3', 'sftp', 'ftps', 'ftp', 'webdav'] as const;

export const BACKUP_TARGET_STATUSES = ['unverified', 'verified', 'failed'] as const;

export const BACKUP_MODES = ['incremental', 'full'] as const;

/** How often an incremental plan starts a new, independent full set. */
export const BACKUP_FULL_INTERVALS = ['never', 'weekly', 'monthly', 'quarterly'] as const;

export const BACKUP_FREQUENCIES = ['hourly', 'daily', 'weekly', 'monthly'] as const;

export const BACKUP_RUN_KINDS = ['backup', 'safety'] as const;

export const BACKUP_RUN_TRIGGERS = ['schedule', 'manual', 'restore'] as const;

/** `warning`: the backup is usable, parts (e.g. one database export) are missing. */
export const BACKUP_RUN_STATUSES = ['queued', 'running', 'succeeded', 'warning', 'failed', 'canceled'] as const;

export const BACKUP_OPEN_STATUSES = ['queued', 'running'] as const;

export const BACKUP_USABLE_STATUSES = ['succeeded', 'warning'] as const;

/** `waiting`: the safety backup runs first; `finishing`: the server restarts and starts its applications again. */
export const BACKUP_RESTORE_STATUSES = [
  'waiting',
  'queued',
  'running',
  'finishing',
  'succeeded',
  'warning',
  'failed',
  'canceled',
] as const;

export const BACKUP_OPEN_RESTORE_STATUSES = ['waiting', 'queued', 'running', 'finishing'] as const;

export const BACKUP_RESTORE_SCOPES = ['server', 'files', 'volumes', 'projects', 'dump'] as const;

/** Client-safe reasons of failed runs, restores and connection tests (the console localizes them). */
export const BACKUP_ERROR_CODES = [
  'target_missing',
  'target_unreachable',
  'target_login_failed',
  'target_host_key_mismatch',
  'target_not_writable',
  'target_certificate_invalid',
  'set_missing',
  'wrong_password',
  'tools_missing',
  'server_unreachable',
  'server_busy',
  'nothing_to_back_up',
  'backup_failed',
  'check_failed',
  'no_space',
  'os_mismatch',
  'project_exists',
  'docker_missing',
  'swarm_task_running',
  'swarm_member',
  'volume_conflict',
  'volume_incomplete',
  'database_closed',
  'restore_failed',
  'safety_backup_failed',
  'interrupted',
  'timeout',
] as const;

/** Exit codes of the host scripts, mapped to {@link BackupErrorCode}. */
export const BACKUP_EXIT_CODES: Record<number, BackupErrorCode> = {
  20: 'server_busy',
  21: 'tools_missing',
  22: 'target_unreachable',
  23: 'target_login_failed',
  24: 'target_host_key_mismatch',
  25: 'target_not_writable',
  26: 'target_certificate_invalid',
  27: 'set_missing',
  28: 'wrong_password',
  29: 'nothing_to_back_up',
  30: 'backup_failed',
  31: 'check_failed',
  32: 'no_space',
  33: 'os_mismatch',
  34: 'project_exists',
  35: 'docker_missing',
  36: 'restore_failed',
  37: 'swarm_task_running',
  38: 'swarm_member',
  39: 'volume_conflict',
  40: 'volume_incomplete',
  41: 'database_closed',
};
