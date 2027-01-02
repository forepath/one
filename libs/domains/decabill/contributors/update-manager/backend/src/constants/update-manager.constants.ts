/** Catalog add-on key, module key and service tab id of the first-party Update Manager add-on. */
export const UPDATE_MANAGER_ADDON_KEY = 'update-manager';

export const UPDATE_MANAGER_MODULE_KEY = 'update-manager';

export const UPDATE_MANAGER_TAB_ID = 'update-manager';

/** Module segment of the detached runs on the host (`/var/lib/decabill/update-manager/runs`). */
export const UPDATE_MANAGER_RUN_MODULE = 'update-manager';

/** Node-action purposes: diagnostics and actions, tooling setup. */
export const UPDATE_MANAGER_PURPOSE = 'update-manager';

export const UPDATE_MANAGER_SETUP_PURPOSE = 'update-manager-setup';

/** Catalog add-on config fields (admin defaults only). */
export const UPDATE_MANAGER_CONFIG_UNINSTALL_ON_DEACTIVATION = 'UPDATES_UNINSTALL_ON_DEACTIVATION';

export const UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES = 'UPDATES_DEFAULT_AUTOMATIC';

/** Package managers the Update Manager manages. */
export const UPDATE_MANAGER_PACKAGE_MANAGERS = ['apt', 'dnf', 'snap', 'flatpak', 'brew'] as const;

export type UpdateManagerPackageManager = (typeof UPDATE_MANAGER_PACKAGE_MANAGERS)[number];

/** Package managers that are detected and listed but not managed. */
export const UPDATE_MANAGER_UNSUPPORTED_MANAGERS = ['zypper', 'pacman', 'apk'] as const;

export type UpdateManagerUnsupportedManager = (typeof UPDATE_MANAGER_UNSUPPORTED_MANAGERS)[number];

/** Automatic updates of the system package manager (unattended-upgrades on apt, dnf-automatic on dnf). */
export const UPDATE_MANAGER_AUTOMATIC_MODES = ['off', 'security', 'all'] as const;

export type UpdateManagerAutomaticMode = (typeof UPDATE_MANAGER_AUTOMATIC_MODES)[number];

export const DEFAULT_UPDATE_MANAGER_AUTOMATIC_MODE: UpdateManagerAutomaticMode = 'security';

/** Upgrade scopes: every pending update, security updates only, or the selected packages. */
export const UPDATE_MANAGER_UPGRADE_SCOPES = ['all', 'security', 'packages'] as const;

export type UpdateManagerUpgradeScope = (typeof UPDATE_MANAGER_UPGRADE_SCOPES)[number];

/** Actions of a run (one detached task on the host). */
export const UPDATE_MANAGER_RUN_ACTIONS = [
  'refresh',
  'upgrade',
  'install',
  'remove',
  'hold',
  'unhold',
  'automatic-updates',
  'reboot',
  'install-tooling',
  'uninstall-tooling',
] as const;

export type UpdateManagerRunAction = (typeof UPDATE_MANAGER_RUN_ACTIONS)[number];

export const UPDATE_MANAGER_RUN_STATUSES = ['running', 'completed', 'failed'] as const;

export type UpdateManagerRunStatus = (typeof UPDATE_MANAGER_RUN_STATUSES)[number];

/** Most packages one install / remove / upgrade / hold request may name. */
export const UPDATE_MANAGER_MAX_PACKAGES = 200;

/** Caps of the overview (pending updates and held packages per manager). */
export const UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER = 2000;

export const UPDATE_MANAGER_MAX_HELD_PER_MANAGER = 500;

/** Host package transactions in the history (newest first). */
export const UPDATE_MANAGER_MAX_HISTORY_ENTRIES = 50;

/** Runs listed per service (newest first). */
export const UPDATE_MANAGER_MAX_RUNS_LISTED = 50;

/** Log tail stored with a finished run and returned for a running one (bytes). */
export const UPDATE_MANAGER_STORED_LOG_BYTES = 16 * 1024;

export const UPDATE_MANAGER_LIVE_LOG_BYTES = 64 * 1024;

/** A run still "running" after this long is stopped and failed (hung package manager). */
export const UPDATE_MANAGER_RUN_MAX_DURATION_MS = 12 * 60 * 60 * 1000;

/** Writes start tasks on the host: same limit as the Container Manager's writes. */
export const UPDATE_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
