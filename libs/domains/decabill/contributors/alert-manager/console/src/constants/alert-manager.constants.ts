/** Key of the add-on, also of its state. */
export const ALERT_MANAGER_KEY = 'alert-manager';
/** Service tab of the add-on (backend `serviceTabs[].id`). */
export const ALERTS_TAB_ID = 'alert-manager';
/** Contributor pages (backend navigation entry ids). */
export const ALERT_CHANNELS_PAGE_ID = 'alert-channels';
export const ALERT_PRESETS_PAGE_ID = 'alert-presets';
/** Route data flag of the admin pages (admin endpoints). */
export const ALERTS_ADMIN_ROUTE_DATA_KEY = 'alertsAdmin';
/** Rules are checked every minute. */
export const ALERTS_POLL_MS = 60_000;
/** Test messages usually arrive within seconds: reload their result then. */
export const ALERTS_TEST_RELOAD_MS = 4000;

export const ALERT_WINDOW_MINUTES = [5, 15, 30, 60, 180, 360, 720, 1440, 10_080];
export const ALERT_FOR_MINUTES = [0, 5, 10, 15, 30, 60, 180, 360, 720, 1440];
export const ALERT_REMINDER_MINUTES = [30, 60, 180, 360, 720, 1440];
export const ALERT_MUTE_MINUTES = [60, 240, 1440, 10_080, 43_200];

/** The most alerts the API accepts in one preset. */
export const ALERT_PRESET_MAX_RULES = 50;
