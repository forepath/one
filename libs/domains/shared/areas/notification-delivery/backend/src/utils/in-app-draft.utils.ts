import { randomUUID } from 'node:crypto';

import {
  IN_APP_NOTIFICATION_LIMITS,
  IN_APP_NOTIFICATION_SEVERITIES,
  IN_APP_NOTIFICATION_TYPE_PATTERN,
  type InAppNotificationDefaultMessage,
  type InAppNotificationDraft,
  type InAppNotificationEvent,
  normalizeInAppResolveKey,
  sanitizeInAppParams,
  sanitizeInAppText,
} from '@forepath/notification-delivery-api';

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
