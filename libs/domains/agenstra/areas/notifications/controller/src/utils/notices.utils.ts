import { type AgenstraNoticeRule, type NoticeData, textOf } from '@agenstra/notifications-api';
import type { InAppNotice, PublishedEvent } from '@forepath/notification-delivery-api';

import { listNoticeRooms } from './notice-rooms.utils';

const isNoticeValue = (value: unknown): boolean =>
  value === null || ['string', 'number', 'boolean'].includes(typeof value);

/** The listed fields that are texts, numbers, flags or `null`. Everything else never reaches a console. */
export const pickNoticeParams = (data: NoticeData, fields: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(fields.filter((field) => isNoticeValue(data[field])).map((field) => [field, data[field]]));

/** `null` when the event neither becomes a notice nor ends a problem. */
export function toInAppNotice(rule: AgenstraNoticeRule, event: PublishedEvent): InAppNotice | null {
  const data: NoticeData = event.data ?? {};
  const clientId = event.clientId ?? (textOf(data, 'clientId') || undefined);
  const resolves = rule.resolves?.(data, clientId) ?? undefined;
  const ownSeverity = typeof rule.severity === 'function' ? rule.severity(data) : rule.severity;
  // Routine events are only worth a notice when they end a problem
  const recoveryOnly = !!resolves && (!!rule.recoveryOnly || (!ownSeverity && !!rule.recovery));
  const severity = ownSeverity ?? (resolves && !rule.recoveryOnly ? rule.recovery : null);

  if (!severity || (rule.recoveryOnly && !resolves)) return null;

  const resolveKey = rule.resolveKey?.(data, clientId);
  const limit = recoveryOnly ? undefined : rule.limit;

  return {
    resolves,
    message: {
      rooms: listNoticeRooms(rule.audience, clientId, data),
      draft: {
        type: event.type,
        severity,
        source: 'platform',
        params: { ...pickNoticeParams(data, rule.params), ...(clientId ? { clientId } : {}) },
        ...(resolveKey ? { resolveKey } : {}),
      },
      limit: limit && { key: limit.key(clientId, data), events: limit.events, windowMs: limit.windowMs },
      recoveryOnly: recoveryOnly || undefined,
    },
  };
}
