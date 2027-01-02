import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

export const toLink = (
  commands: readonly unknown[],
  queryParams?: NotificationLink['queryParams'],
): NotificationLink => ({ commands, queryParams });

/** The page of the workspace, or the list of workspaces. */
export function toWorkspace(event: ServerNotificationEvent): NotificationLink {
  const clientId = notificationParam(event, 'clientId');

  return toLink(clientId ? ['/clients', clientId] : ['/clients']);
}

/** A page that shows one workspace (`/<page>/<clientId>`), or the page itself without a workspace. */
export const toWorkspacePage =
  (page: string) =>
  (event: ServerNotificationEvent): NotificationLink => {
    const clientId = notificationParam(event, 'clientId');

    return toLink(clientId ? [`/${page}`, clientId] : [`/${page}`]);
  };

/** The chat of an environment, or the workspace when the event has no environment. */
export const toEnvironment =
  (agentKey = 'agentId') =>
  (event: ServerNotificationEvent): NotificationLink => {
    const clientId = notificationParam(event, 'clientId');
    const agentId = notificationParam(event, agentKey);

    return clientId && agentId ? toLink(['/clients', clientId, 'agents', agentId]) : toWorkspace(event);
  };
