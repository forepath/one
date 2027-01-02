import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

/** " in <workspace>", empty when the event names none. */
export function workspaceSuffixOf(event: ServerNotificationEvent): string {
  const name = notificationParam(event, 'clientName');

  return name ? $localize`:@@agenstraNotifications-inWorkspace: in ${name}:workspace:` : '';
}

/** Name of the workspace, or general words. */
export function workspaceNameOf(event: ServerNotificationEvent): string {
  return notificationParam(event, 'clientName') || $localize`:@@agenstraNotifications-aWorkspace:a workspace`;
}
