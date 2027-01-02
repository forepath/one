import type { NoticeRule } from '@decabill/notifications-api';
import type { EventData, EventSeverity } from '@forepath/shared/backend/util-contributors';

export type NoticeValue = string | number | boolean | null;

/** Message in the consoles that follows from an event. */
export interface EventMessage {
  type: string;
  audience: string;
  severity: EventSeverity;
  params: Record<string, NoticeValue>;
  /** Key of the problem that it reports. */
  resolveKey?: string;
}

const isNoticeValue = (value: unknown): value is NoticeValue =>
  value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);

/** The listed fields that are texts, numbers, flags or `null`. Everything else never reaches a console. */
export function pickNoticeParams(
  data: EventData | null | undefined,
  params: NoticeRule['params'],
): Record<string, NoticeValue> {
  const picked: Record<string, NoticeValue> = {};

  if (!data || typeof data !== 'object') return picked;

  for (const param of params) {
    const [name, field] = typeof param === 'string' ? [param, param] : param;
    const value = Object.prototype.hasOwnProperty.call(data, field) ? data[field] : undefined;

    if (isNoticeValue(value)) picked[name] = value;
  }

  return picked;
}

/** `null` when the event is not worth a message. */
export function toEventMessage(type: string, data: EventData, notice: NoticeRule | undefined): EventMessage | null {
  if (!notice) return null;

  const severity = typeof notice.severity === 'function' ? notice.severity(data ?? {}) : notice.severity;

  if (!severity) return null;

  const resolveKey = notice.resolveKey?.(data ?? {});

  return {
    type,
    audience: notice.audience,
    severity,
    params: pickNoticeParams(data, notice.params),
    ...(resolveKey ? { resolveKey } : {}),
  };
}
