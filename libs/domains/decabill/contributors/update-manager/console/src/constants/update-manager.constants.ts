/** Same id as the service tab of the backend. */
export const UPDATE_MANAGER_TAB_ID = 'update-manager';

/** Name of the state in the store. */
export const UPDATE_MANAGER_FEATURE_KEY = 'update-manager';

/** Most packages one request may name (same limit as the API). */
export const UPDATE_MANAGER_MAX_PACKAGES = 200;

/** A running task is checked this often (its output streams into the open detail). */
export const UPDATE_MANAGER_RUN_POLL_MS = 4_000;

/** Pixels from the bottom that still count as the end when the output of a task scrolls along. */
export const UPDATE_MANAGER_STICK_BOTTOM_PX = 32;
