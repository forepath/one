import type { InAppNotificationSeverity } from '../types/in-app-notification.types';

export const IN_APP_NOTIFICATION_SEVERITIES: readonly InAppNotificationSeverity[] = [
  'success',
  'info',
  'warning',
  'danger',
];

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
