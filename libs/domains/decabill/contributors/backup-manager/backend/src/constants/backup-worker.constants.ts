export const START_TIMEOUT_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
/** A restarted server gets this long to come back and start its applications. */
export const FINISH_TIMEOUT_MS = 2 * HOUR_MS;
/** Failed removals are tried again after this pause. */
export const CLEANUP_RETRY_MS = 6 * HOUR_MS;
/** A run the server does not know (yet) is given up after this. */
export const UNKNOWN_GRACE_MS = 10 * 60_000;
export const CHECK_INTERVAL_MS = 7 * DAY_MS;
/** Cloud-init of a fresh server can take a while. */
export const REACHABLE_TIMEOUT_MS = 10 * 60_000;
export const SETUP_TIMEOUT_MS = 25 * 60_000;
