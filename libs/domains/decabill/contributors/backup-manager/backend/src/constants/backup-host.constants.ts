/** Module segment of the detached runs on the host. */
export const BACKUP_RUN_MODULE = 'backup-manager';

export const BACKUP_PURPOSE = 'backup-manager';

export const BACKUP_SETUP_PURPOSE = 'backup-manager-setup';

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

export const BACKUP_READY_MARKER = 'DECABILL_BACKUP_READY';

export const BACKUP_REMOVED_MARKER = 'DECABILL_BACKUP_REMOVED';

export const BACKUP_TARGET_OK_MARKER = 'DECABILL_BACKUP_TARGET_OK';

/** Paths used by the restore (kept in one place for the uninstall script). */
export const BACKUP_HOST_PATHS = [BACKUP_TOOLS_DIR, BACKUP_CACHE_DIR, BACKUP_STATE_DIR] as const;

/** Days that a copy of data stays after it was put back into the database. */
export const SAFETY_COPY_DAYS = 14;

/** Folders of containers that are remembered: the ones seen last. */
export const REMEMBERED_FOLDERS = 5000;
