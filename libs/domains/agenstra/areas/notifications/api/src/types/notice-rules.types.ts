import type { InAppNotificationSeverity } from '@forepath/notification-delivery-api';

export type NoticeData = Readonly<Record<string, unknown>>;

/**
 * Who gets the notice:
 * - `workspace`: everyone with access to the workspace of the event, without one only the staff
 * - `staff`: administrators and managers
 * - `{ initiator }`: the user whose id is in this field. When it is empty, the workspace
 */
export type NoticeAudience = 'workspace' | 'staff' | { initiator: string };

/** Notice in the consoles that follows from an event. */
export interface AgenstraNoticeRule {
  /** `null` when this event is not worth a notice, for example a routine success. */
  severity: InAppNotificationSeverity | ((data: NoticeData) => InAppNotificationSeverity | null);
  /** Fields of the event for the text: ids, names, states and counts. Never texts, secrets or addresses. */
  params: readonly string[];
  audience: NoticeAudience;
  /** For sources that report a lot. */
  limit?: { key: (clientId: string | undefined, data: NoticeData) => string; events: number; windowMs: number };
  /** Key of the problem that the event reports. The notice stays open until an event with the key in `resolves`. */
  resolveKey?: (data: NoticeData, clientId: string | undefined) => string | null;
  /** Key of the problem that the event ends. */
  resolves?: (data: NoticeData, clientId: string | undefined) => string | null;
  /** Severity of the recovery when the event ends an open problem but is not worth a notice of its own. */
  recovery?: InAppNotificationSeverity;
  /** The event is only shown when it ends an open problem. */
  recoveryOnly?: boolean;
}

/** By the name of the event. Events without a rule only go to webhooks. */
export type AgenstraNoticeRules = Readonly<Partial<Record<string, AgenstraNoticeRule>>>;
