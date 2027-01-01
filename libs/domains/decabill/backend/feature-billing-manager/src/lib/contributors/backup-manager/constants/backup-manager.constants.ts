/** Shared constants of the Backups add-on (contributor `backup-manager`). */
export const BACKUP_MODULE_KEY = 'backup-manager';
export const BACKUP_ADDON_KEY = 'backup-manager';
export const BACKUP_DISPLAY_NAME = 'Backups';
export const BACKUP_TAB_ID = 'backups';
export const BACKUP_NAVIGATION_ENTRY_ID = 'backups';
export const BACKUP_TARGETS_ENTRY_ID = 'backup-targets';
export const BACKUP_NAVIGATION_ICON = 'cloud-arrow-up';
export const BACKUP_TARGETS_ICON = 'device-hdd';
export const BACKUP_JOB = 'backup-runner';
export const BACKUP_CONFIG_UNINSTALL = 'BACKUPS_UNINSTALL_ON_DEACTIVATION';
export const BACKUP_WRITE_THROTTLE = { default: { limit: 20, ttl: 60_000 } } as const;
export const BACKUP_CONTAINER_MODULE_KEY = 'container-manager';
export const BACKUP_APP_STORE_MODULE_KEY = 'application-store';

/** Module segment of the detached runs on the host. */
export const BACKUP_RUN_MODULE = 'backup-manager';
export const BACKUP_PURPOSE = 'backup-manager';
export const BACKUP_SETUP_PURPOSE = 'backup-manager-setup';

export const BACKUP_TARGET_TYPES = ['s3', 'sftp', 'ftps', 'ftp', 'webdav'] as const;
export type BackupTargetType = (typeof BACKUP_TARGET_TYPES)[number];

export const BACKUP_TARGET_STATUSES = ['unverified', 'verified', 'failed'] as const;
export type BackupTargetStatus = (typeof BACKUP_TARGET_STATUSES)[number];

export const BACKUP_MODES = ['incremental', 'full'] as const;
export type BackupMode = (typeof BACKUP_MODES)[number];

/** How often an incremental plan starts a new, independent full set. */
export const BACKUP_FULL_INTERVALS = ['never', 'weekly', 'monthly', 'quarterly'] as const;
export type BackupFullInterval = (typeof BACKUP_FULL_INTERVALS)[number];

export const BACKUP_FREQUENCIES = ['hourly', 'daily', 'weekly', 'monthly'] as const;
export type BackupFrequency = (typeof BACKUP_FREQUENCIES)[number];

export const BACKUP_RUN_KINDS = ['backup', 'safety'] as const;
export type BackupRunKind = (typeof BACKUP_RUN_KINDS)[number];

export const BACKUP_RUN_TRIGGERS = ['schedule', 'manual', 'restore'] as const;
export type BackupRunTrigger = (typeof BACKUP_RUN_TRIGGERS)[number];

/** `warning`: the backup is usable, parts (e.g. one database export) are missing. */
export const BACKUP_RUN_STATUSES = ['queued', 'running', 'succeeded', 'warning', 'failed', 'canceled'] as const;
export type BackupRunStatus = (typeof BACKUP_RUN_STATUSES)[number];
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
export type BackupRestoreStatus = (typeof BACKUP_RESTORE_STATUSES)[number];
export const BACKUP_OPEN_RESTORE_STATUSES = ['waiting', 'queued', 'running', 'finishing'] as const;

export const BACKUP_RESTORE_SCOPES = ['server', 'files', 'volumes', 'projects', 'dump'] as const;
export type BackupRestoreScope = (typeof BACKUP_RESTORE_SCOPES)[number];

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
export type BackupErrorCode = (typeof BACKUP_ERROR_CODES)[number];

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

export function backupExitCode(code: BackupErrorCode): number {
  const entry = Object.entries(BACKUP_EXIT_CODES).find(([, value]) => value === code);

  if (!entry) throw new Error(`No exit code for ${code}`);

  return Number(entry[0]);
}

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

/** Tools on the host. */
export const BACKUP_TOOLS_DIR = '/opt/decabill-backup';
export const BACKUP_CACHE_DIR = '/var/cache/decabill-backup';
export const BACKUP_STATE_DIR = '/var/lib/decabill/backup-manager';
/** tmpfs: credentials of a run live here only while it runs. */
export const BACKUP_SECRETS_DIR = '/run/decabill-backup';
/** Always empty; only a restore sees the server below it, in a mount namespace of its own. Never removed with its content. */
export const BACKUP_VIEW_DIR = '/run/decabill-backup-view';
/** Lets one backup, restore or cleanup run on a server at a time. */
export const BACKUP_LOCK_PATH = '/run/decabill-backup.lock';
/** Copies made for backups with paused containers; one folder per run. */
export const BACKUP_COPY_DIR = `${BACKUP_STATE_DIR}/copy`;
/** Removes such copies at the start of the server, when a backup ended with it. */
export const BACKUP_TMPFILES_PATH = '/etc/tmpfiles.d/decabill-backup.conf';
/** Locked volumes of swarm services (written by the Containers add-on). */
export const BACKUP_VOLUMES_DIR = '/var/lib/decabill/volumes';
export const BACKUP_FINISH_UNIT = 'decabill-backup-finish.service';

export const BACKUP_RESTIC_VERSION = '0.20.0';
export const BACKUP_RCLONE_VERSION = '1.76.1';

/** Pinned downloads (official SHA256SUMS of both projects); the install refuses any other content. */
export const BACKUP_TOOL_DOWNLOADS = {
  amd64: {
    restic: {
      url: `https://github.com/restic/restic/releases/download/v${BACKUP_RESTIC_VERSION}/restic_${BACKUP_RESTIC_VERSION}_linux_amd64.bz2`,
      sha256: '0ccd9fa7885074a24603b051e01bf9bd8b5e45d6a1791e9d9887e9e9372107f7',
    },
    rclone: {
      url: `https://downloads.rclone.org/v${BACKUP_RCLONE_VERSION}/rclone-v${BACKUP_RCLONE_VERSION}-linux-amd64.zip`,
      sha256: '76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31',
    },
  },
  arm64: {
    restic: {
      url: `https://github.com/restic/restic/releases/download/v${BACKUP_RESTIC_VERSION}/restic_${BACKUP_RESTIC_VERSION}_linux_arm64.bz2`,
      sha256: '1188daded239bccb5952a01d2ad33e77a0d3dc34f9d9fc1e7fdda618d44938ef',
    },
    rclone: {
      url: `https://downloads.rclone.org/v${BACKUP_RCLONE_VERSION}/rclone-v${BACKUP_RCLONE_VERSION}-linux-arm64.zip`,
      sha256: '3eef4b7ed3f71f9d8c37ab63939caafb35f61441819bb91c53b4ce5c1181c698',
    },
  },
} as const;
