/** Upper bound for one template pattern test (patterns come from repositories and run against customer input). */
export const APP_STORE_PATTERN_TIMEOUT_MS = 50;

/** The limit is wall-clock time: on a busy server an ordinary test may need a second, longer try. */
export const APP_STORE_PATTERN_RETRY_TIMEOUT_MS = 250;
