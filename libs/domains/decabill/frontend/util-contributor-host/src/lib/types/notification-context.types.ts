import type { NotificationLink, ServerNotificationEvent } from '@forepath/shared/frontend/util-contributor-ui';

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
