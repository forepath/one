/** Shared constants of the Alerts add-on (contributor `alert-manager`). */
export const ALERT_MODULE_KEY = 'alert-manager';
export const ALERT_ADDON_KEY = 'alert-manager';
export const ALERT_DISPLAY_NAME = 'Alerts';
export const ALERT_TAB_ID = 'alert-manager';
export const ALERT_CHANNELS_ENTRY_ID = 'alert-channels';
export const ALERT_PRESETS_ENTRY_ID = 'alert-presets';
export const ALERT_CHANNELS_ICON = 'bell';
export const ALERT_PRESETS_ICON = 'ui-checks';

export const ALERT_EVALUATE_JOB = 'alert-evaluation';
export const ALERT_HOST_SAMPLES_JOB = 'alert-host-samples';
export const ALERT_MAINTENANCE_JOB = 'alert-maintenance';
export const ALERT_READ_SCOPE = 'alerts:read';
/** Task on the customer dashboard: one per running alert. */
export const ALERT_CUSTOMER_TASK_TYPE = `${ALERT_MODULE_KEY}.firing`;
/** Own queue and worker: receivers that answer slowly never hold up billing jobs. */
export const ALERT_DELIVERY_QUEUE_NAME = 'billing-alerts';
export const ALERT_DELIVERY_JOB_NAME = 'alert-delivery.unit';
export const ALERT_DELIVERY_CONCURRENCY = 5;
export const ALERT_DELIVERY_MAX_ATTEMPTS = 3;
export const ALERT_DELIVERY_TIMEOUT_MS = 5_000;
/** The request together with looking up the name of the receiver. */
export const ALERT_DELIVERY_TOTAL_TIMEOUT_MS = 7_000;
/** Checking a new address, and how many checks of one customer run at the same time. */
export const ALERT_ADDRESS_CHECK_TIMEOUT_MS = 5_000;
export const ALERT_ADDRESS_CHECKS_AT_ONCE = 2;
/** Requests of one customer that run at the same time in one worker. */
export const ALERT_DELIVERY_MAX_IN_FLIGHT = 2;
/** After this many messages in a row without an answer the channel pauses. */
export const ALERT_CHANNEL_PAUSE_AFTER = 3;
export const ALERT_CHANNEL_PAUSE_MS = 60 * 60_000;
/** How often a new address may end a pause, per customer and hour. */
export const ALERT_PAUSE_ENDS_PER_HOUR = 5;

export const ALERT_PURPOSE = 'alert-manager';
export const ALERT_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } } as const;
/** Actions that send something to an address outside Decabill. */
export const ALERT_SEND_THROTTLE = { default: { limit: 6, ttl: 60_000 } } as const;

export const ALERT_EVENT_TRIGGERED = 'alert.triggered';
export const ALERT_EVENT_RESOLVED = 'alert.resolved';
export const ALERT_EMAIL_EVENT_MESSAGE = 'alert.channel_message';
export const ALERT_EMAIL_EVENT_CODE = 'alert.channel_code_requested';
export const ALERT_EMAIL_TEMPLATE_MESSAGE = 'alert-message';
export const ALERT_EMAIL_TEMPLATE_CODE = 'alert-channel-code';

/** `login_email` follows the login email of the account; it always exists and cannot be deleted. */
export const ALERT_CHANNEL_KINDS = ['login_email', 'email', 'webhook', 'slack', 'discord', 'teams'] as const;
export type AlertChannelKind = (typeof ALERT_CHANNEL_KINDS)[number];
export const ALERT_CREATABLE_CHANNEL_KINDS = ['email', 'webhook', 'slack', 'discord', 'teams'] as const;
export type AlertCreatableChannelKind = (typeof ALERT_CREATABLE_CHANNEL_KINDS)[number];

export const ALERT_RULE_ORIGINS = ['predefined', 'preset', 'own'] as const;
export type AlertRuleOrigin = (typeof ALERT_RULE_ORIGINS)[number];

export const ALERT_RULE_STATES = ['ok', 'pending', 'firing'] as const;
export type AlertRuleState = (typeof ALERT_RULE_STATES)[number];

export const ALERT_INCIDENT_STATUSES = ['firing', 'resolved'] as const;
export type AlertIncidentStatus = (typeof ALERT_INCIDENT_STATUSES)[number];

/** Why an alert ended. Only `recovered` is a recovery; the others end it without a message. */
export const ALERT_END_REASONS = [
  'recovered',
  'rule_disabled',
  'rule_changed',
  'rule_deleted',
  'unavailable',
  'service_ended',
] as const;
export type AlertEndReason = (typeof ALERT_END_REASONS)[number];

export const ALERT_MESSAGE_KINDS = ['triggered', 'resolved', 'reminder', 'test'] as const;
export type AlertMessageKind = (typeof ALERT_MESSAGE_KINDS)[number];

export const ALERT_DELIVERY_STATUSES = ['queued', 'sent', 'failed', 'skipped'] as const;
export type AlertDeliveryStatus = (typeof ALERT_DELIVERY_STATUSES)[number];

/** Client-safe reasons of a message that was not delivered. */
export const ALERT_DELIVERY_ERRORS = [
  'rate_limited',
  'channel_disabled',
  'channel_paused',
  'channel_unconfirmed',
  'no_address',
  'address_refused',
  'rejected',
  'timeout',
  'unreachable',
  'internal',
] as const;
export type AlertDeliveryError = (typeof ALERT_DELIVERY_ERRORS)[number];

export const ALERT_NAME_MAX_LENGTH = 100;
export const ALERT_MAX_WINDOW_MINUTES = 7 * 24 * 60;
export const ALERT_MIN_WINDOW_MINUTES = 5;
export const ALERT_MAX_FOR_MINUTES = 24 * 60;
export const ALERT_REMINDER_MINUTES = [30, 60, 180, 360, 720, 1440] as const;
export const ALERT_MUTE_MAX_MINUTES = 30 * 24 * 60;
export const ALERT_MAX_CHANNELS_PER_RULE = 10;

export const ALERT_CODE_TTL_MS = 15 * 60_000;
export const ALERT_CODE_RESEND_MS = 30_000;
export const ALERT_CODE_MAX_ATTEMPTS = 5;
/** Code emails; the limits of an address apply to all customers of the tenant together. */
export const ALERT_CODES_PER_ADDRESS_HOUR = 3;
export const ALERT_CODES_PER_ADDRESS_DAY = 10;
export const ALERT_CODES_PER_USER_DAY = 20;

/** Provider APIs are asked at most this often per service (they have rate limits). */
export const ALERT_PROVIDER_INTERVAL_MS = 5 * 60_000;
/** Sources that do not answer are asked less and less often, up to this distance. */
export const ALERT_PROVIDER_MAX_BACKOFF_MS = 60 * 60_000;
/** Requests a minute to the own cloud accounts of one customer; they do not count towards the shared limit. */
export const ALERT_OWN_ACCOUNT_CALLS = 10;
export const ALERT_HOST_SAMPLE_INTERVAL_MS = 5 * 60_000;
