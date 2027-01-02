/** Catalog addon key, module key and service tab id of the first-party Antivirus add-on. */
export const ANTIVIRUS_MODULE_KEY = 'antivirus';
export const ANTIVIRUS_ADDON_KEY = 'antivirus';
export const ANTIVIRUS_TAB_ID = 'antivirus';

/** Node action purposes: diagnostics and actions, install / uninstall. */
export const ANTIVIRUS_PURPOSE = 'antivirus';
export const ANTIVIRUS_SETUP_PURPOSE = 'antivirus-setup';

/** Segment of the detached runs (`/var/lib/decabill/antivirus/runs`, units `decabill-antivirus-<scanId>`). */
export const ANTIVIRUS_RUN_MODULE = 'antivirus';

/** Add-on config fields (catalog defaults; never shown in the order form). */
export const ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION = 'ANTIVIRUS_UNINSTALL_ON_DEACTIVATION';
export const ANTIVIRUS_CONFIG_SCANNER_MODE = 'ANTIVIRUS_SCANNER_MODE';

export const ANTIVIRUS_SCANNER_MODES = ['auto', 'daemon', 'on-demand'] as const;
export type AntivirusScannerModeSetting = (typeof ANTIVIRUS_SCANNER_MODES)[number];
/** Effective scanner mode on the host (`auto` resolves to one of these at install time). */
export type AntivirusScannerMode = 'daemon' | 'on-demand';

/** `auto` runs the resident scanner (clamd, about 1.2 GB RAM with the signatures) from this much memory on. */
export const ANTIVIRUS_DAEMON_MIN_MEMORY_KB = 3 * 1024 * 1024;

/** Host paths owned by Decabill. */
export const ANTIVIRUS_HOST_CONFIG_DIR = '/etc/decabill/antivirus';
export const ANTIVIRUS_HOST_LIB_DIR = '/usr/local/lib/decabill/antivirus';
export const ANTIVIRUS_HOST_STATE_DIR = '/var/lib/decabill/antivirus';
export const ANTIVIRUS_HOST_RUNS_DIR = '/var/lib/decabill/antivirus/runs';
export const ANTIVIRUS_HOST_QUARANTINE_DIR = '/var/lib/decabill/antivirus/quarantine';
export const ANTIVIRUS_SCAN_RUNNER = '/usr/local/lib/decabill/antivirus/scan.sh';
export const ANTIVIRUS_SCHEDULED_UNIT = 'decabill-antivirus-scheduled';

/** Scan targets: absolute paths of a safe character set (they end up in generated scripts, always quoted). */
export const ANTIVIRUS_SCAN_PATH_PATTERN = /^\/[A-Za-z0-9._/@+=,:~-]*$/;
export const ANTIVIRUS_SCAN_PATH_MAX_LENGTH = 512;
export const ANTIVIRUS_MAX_SCAN_PATHS = 16;

/** Findings persisted per scan (the rest is counted only). */
export const ANTIVIRUS_MAX_FINDINGS = 500;
/** Scans listed in the overview. */
export const ANTIVIRUS_SCAN_LIST_LIMIT = 50;
/** Host scans considered per status read (newest first). */
export const ANTIVIRUS_HOST_SCAN_LIMIT = 100;

/** ClamAV signature names (`Win.Test.EICAR_HDB-1`, `Unix.Trojan.Mirai-123`, `Heuristics.Encrypted.PDF`). */
export const ANTIVIRUS_SIGNATURE_PATTERN = /^[A-Za-z0-9._:+-]{1,200}$/;

export const ANTIVIRUS_SCHEDULE_FREQUENCIES = ['off', 'daily', 'weekly'] as const;
export type AntivirusScheduleFrequency = (typeof ANTIVIRUS_SCHEDULE_FREQUENCIES)[number];
export const ANTIVIRUS_SCHEDULE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ANTIVIRUS_SCAN_TARGETS = ['full', 'paths'] as const;
export type AntivirusScanTarget = (typeof ANTIVIRUS_SCAN_TARGETS)[number];

export const ANTIVIRUS_FINDING_ACTIONS = ['quarantine', 'delete'] as const;
export type AntivirusFindingAction = (typeof ANTIVIRUS_FINDING_ACTIONS)[number];

export const ANTIVIRUS_QUARANTINE_ACTIONS = ['restore', 'delete'] as const;
export type AntivirusQuarantineAction = (typeof ANTIVIRUS_QUARANTINE_ACTIONS)[number];

/** freshclam `Checks` (database checks per day). */
export const ANTIVIRUS_MIN_CHECKS_PER_DAY = 1;
export const ANTIVIRUS_MAX_CHECKS_PER_DAY = 50;

/** Error code of the overview when ClamAV is missing (the console offers "Install ClamAV"). */
export const ANTIVIRUS_NOT_INSTALLED_CODE = 'ANTIVIRUS_NOT_INSTALLED';

export const ANTIVIRUS_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Writes start jobs on the host (scans, installs, signature updates): same limit as the Container Manager. */
export const ANTIVIRUS_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
