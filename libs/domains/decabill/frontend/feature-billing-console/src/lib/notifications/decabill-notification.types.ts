import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import type { NotificationPresenter } from '@forepath/shared/frontend/feature-notification-center';

/**
 * What contributor presenters need from the console: links that follow the viewer (customers open their own pages,
 * admins and managers the administration pages).
 */
export interface DecabillNotificationContext {
  /** Whether the viewer may use the administration (admins, managers). */
  isStaff(): boolean;
  /** Service detail page of the event's `subscriptionId` / `itemId` (optionally a tab); `null` without ids. */
  serviceLink(event: ServerNotificationEvent, tab?: string): NotificationLink | null;
}

/** Presenters keyed by event type (`antivirus_threat.detected`) or, for module notices, by notice code. */
export type DecabillNotificationPresenters = Readonly<Record<string, NotificationPresenter>>;
