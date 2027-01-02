/** Same id as the service tab of the backend. */
export const ANTIVIRUS_TAB_ID = 'antivirus';

/** Name of the state in the store. */
export const ANTIVIRUS_FEATURE_KEY = 'antivirus';

/** Same limits as the API. */
export const ANTIVIRUS_MAX_SCAN_PATHS = 16;
export const ANTIVIRUS_SCAN_PATH_PATTERN = /^\/[A-Za-z0-9._/@+=,:~-]*$/;

/** Signatures older than this count as outdated (freshclam checks several times a day). */
export const ANTIVIRUS_SIGNATURES_STALE_MS = 3 * 86_400_000;

/** Status poll while a scan, an install or a removal runs. */
export const ANTIVIRUS_BUSY_POLL_MS = 15_000;
/** Detail poll of a running scan (log tail). */
export const ANTIVIRUS_SCAN_POLL_MS = 10_000;
