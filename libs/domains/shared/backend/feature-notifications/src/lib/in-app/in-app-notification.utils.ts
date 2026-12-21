import { randomUUID } from 'node:crypto';

import {
  IN_APP_NOTIFICATION_LIMITS,
  IN_APP_NOTIFICATION_RESOLVE_KEY_PATTERN,
  IN_APP_NOTIFICATION_TYPE_PATTERN,
} from './in-app-notification.constants';
import {
  IN_APP_NOTIFICATION_SEVERITIES,
  type InAppNotificationDefaultMessage,
  type InAppNotificationDraft,
  type InAppNotificationEvent,
  type InAppNotificationParamValue,
} from './in-app-notification.types';

/** Room of one user's sockets. */
export function inAppUserRoom(userId: string): string {
  return `user:${userId}`;
}

/** Socket.IO room name of a product room inside its scope (rooms never cross tenants / instances). */
export function scopedInAppRoom(scopeKey: string, room: string): string {
  return `${scopeKey}::${room}`;
}

const PARAM_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
// Control characters (incl. bidi overrides) are dropped from every text that reaches a console.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Plain text, control characters removed, whitespace collapsed, capped. */
export function sanitizeInAppText(value: string, maxLength: number): string {
  const text = value.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();

  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

/** Keeps primitive params only (strings capped), drops nested values, functions and invalid keys. */
export function sanitizeInAppParams(
  params: Record<string, unknown> | undefined,
): Record<string, InAppNotificationParamValue> {
  const result: Record<string, InAppNotificationParamValue> = {};

  if (!params || typeof params !== 'object') {
    return result;
  }

  for (const [key, value] of Object.entries(params)) {
    if (Object.keys(result).length >= IN_APP_NOTIFICATION_LIMITS.maxParams) {
      break;
    }

    if (key.length > IN_APP_NOTIFICATION_LIMITS.maxParamKeyLength || !PARAM_KEY_PATTERN.test(key)) {
      continue;
    }

    if (value === null) {
      result[key] = null;
    } else if (typeof value === 'boolean') {
      result[key] = value;
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        result[key] = value;
      }
    } else if (typeof value === 'string') {
      result[key] = sanitizeInAppText(value, IN_APP_NOTIFICATION_LIMITS.maxParamStringLength);
    } else if (value instanceof Date && !Number.isNaN(value.getTime())) {
      result[key] = value.toISOString();
    }
  }

  return result;
}

function sanitizeDefaultMessage(
  message: InAppNotificationDefaultMessage | undefined,
): InAppNotificationDefaultMessage | undefined {
  if (!message || typeof message !== 'object') {
    return undefined;
  }

  const result: InAppNotificationDefaultMessage = {};

  for (const language of ['en', 'de'] as const) {
    const text = message[language];

    if (typeof text === 'string' && text.trim()) {
      result[language] = sanitizeInAppText(text, IN_APP_NOTIFICATION_LIMITS.maxDefaultMessageLength);
    }
  }

  return result.en || result.de ? result : undefined;
}

/** A valid resolve key or `undefined`. */
export function normalizeInAppResolveKey(key: unknown): string | undefined {
  if (typeof key !== 'string' || key.length > 200) {
    return undefined;
  }

  const normalized = key.toLowerCase();

  return IN_APP_NOTIFICATION_RESOLVE_KEY_PATTERN.test(normalized) ? normalized : undefined;
}

/** Validated event from a draft; `null` when type or severity are invalid. */
export function sanitizeInAppNotificationDraft(draft: InAppNotificationDraft): InAppNotificationEvent | null {
  if (
    !draft ||
    typeof draft.type !== 'string' ||
    draft.type.length > 120 ||
    !IN_APP_NOTIFICATION_TYPE_PATTERN.test(draft.type)
  ) {
    return null;
  }

  if (!IN_APP_NOTIFICATION_SEVERITIES.includes(draft.severity)) {
    return null;
  }

  const occurredAt = draft.occurredAt ? new Date(draft.occurredAt) : new Date();
  const source =
    typeof draft.source === 'string' && draft.source.trim()
      ? sanitizeInAppText(draft.source, IN_APP_NOTIFICATION_LIMITS.maxSourceLength)
      : 'platform';
  const defaultMessage = sanitizeDefaultMessage(draft.defaultMessage);
  const resolveKey = normalizeInAppResolveKey(draft.resolveKey);

  return {
    id: randomUUID(),
    type: draft.type,
    severity: draft.severity,
    occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date().toISOString() : occurredAt.toISOString(),
    params: sanitizeInAppParams(draft.params),
    source,
    ...(defaultMessage ? { defaultMessage } : {}),
    ...(resolveKey ? { resolveKey } : {}),
  };
}

/** Distinct, non-empty rooms (capped). */
export function normalizeInAppRooms(rooms: readonly string[]): string[] {
  return [...new Set(rooms.filter((room) => typeof room === 'string' && room.length > 0))].slice(
    0,
    IN_APP_NOTIFICATION_LIMITS.maxRooms,
  );
}
