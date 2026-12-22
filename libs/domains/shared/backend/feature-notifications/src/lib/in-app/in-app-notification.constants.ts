/** Default Socket.IO namespace of the in-app notification channel (overridable per product via env). */
export const IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE = 'socket/notifications';

/** Server → client: one {@link InAppNotificationEvent}. */
export const IN_APP_NOTIFICATION_EVENT = 'notification';

/** Server → client: connection-level problems (`{ message }`). */
export const IN_APP_NOTIFICATION_ERROR_EVENT = 'error';

/** DI token of the module options. */
export const IN_APP_NOTIFICATIONS_MODULE_OPTIONS = Symbol('IN_APP_NOTIFICATIONS_MODULE_OPTIONS');

/** Limits applied to every published event (sanitizing, see `sanitizeInAppNotificationDraft`). */
export const IN_APP_NOTIFICATION_LIMITS = {
  maxParams: 24,
  maxParamKeyLength: 48,
  maxParamStringLength: 200,
  maxDefaultMessageLength: 500,
  maxSourceLength: 64,
  maxRooms: 50,
} as const;

/** Event types / module codes: lowercase dotted segments (`addon.notice`, `antivirus.signatures_outdated`). */
// Inputs are capped at 120 characters before matching.
// eslint-disable-next-line security/detect-unsafe-regex
export const IN_APP_NOTIFICATION_TYPE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,5}$/;

/** Resolve keys: `<code>:<target>` (lowercase codes, ids). */
export const IN_APP_NOTIFICATION_RESOLVE_KEY_PATTERN = /^[a-z0-9][a-z0-9_.:-]{0,199}$/;

/** Session re-validation interval (token expiry / lock / role, preference and membership changes). */
export const IN_APP_NOTIFICATION_REVALIDATE_MS = 60_000;

/** Default rate limit of module notices: events per key and window. */
export const IN_APP_NOTIFICATION_RATE_LIMIT = { events: 20, windowMs: 60_000 } as const;

/** Server → client: a change of the user's stored notifications ({@link InAppNotificationStateChange}). */
export const IN_APP_NOTIFICATION_STATE_EVENT = 'notificationState';

/** DI token of the product's {@link InAppNotificationRecipientResolver} (optional: without it nothing is stored). */
export const IN_APP_NOTIFICATION_RECIPIENT_RESOLVER = Symbol('IN_APP_NOTIFICATION_RECIPIENT_RESOLVER');

/** Stored notifications are kept this many days (`IN_APP_NOTIFICATION_RETENTION_DAYS`). */
export const IN_APP_NOTIFICATION_DEFAULT_RETENTION_DAYS = 30;

/** At most this many stored notifications per user; older ones are dropped (`IN_APP_NOTIFICATION_MAX_PER_USER`). */
export const IN_APP_NOTIFICATION_DEFAULT_MAX_PER_USER = 500;

/** Most notification ids a relayed state change may carry (a resolution lists a user's resolved copies). */
export const IN_APP_NOTIFICATION_STATE_MAX_IDS = 5_000;

/** Page size of the list endpoint (default / maximum). */
export const IN_APP_NOTIFICATION_PAGE_SIZE = { default: 100, max: 200 } as const;

/** Bulk operations (mark read / remove) accept at most this many ids. */
export const IN_APP_NOTIFICATION_MAX_BULK_IDS = 500;

/** Retention cleanup interval. */
export const IN_APP_NOTIFICATION_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
