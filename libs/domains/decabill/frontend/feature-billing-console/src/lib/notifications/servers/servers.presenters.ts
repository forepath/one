import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import type { NotificationLinks } from '../notification-links.types';

export const serversPresenters = (links: NotificationLinks): DecabillNotificationPresenters => ({
  'node_agent.offline': {
    title: $localize`:@@decabillNotifications-nodeAgentOfflineTitle:Node agent offline`,
    message: (event) =>
      $localize`:@@decabillNotifications-nodeAgentOfflineMessage:The node agent of ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host: stopped reporting.`,
    link: links.adminService,
  },
  'node_agent.online': {
    title: $localize`:@@decabillNotifications-nodeAgentOnlineTitle:Node agent online`,
    message: (event) =>
      $localize`:@@decabillNotifications-nodeAgentOnlineMessage:The node agent of ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host: is connected again.`,
    link: links.adminService,
  },
  'node_action.failed': {
    title: $localize`:@@decabillNotifications-nodeActionFailedTitle:Node action failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-nodeActionFailedMessage:An action (${notificationParam(event, 'purpose')}:purpose:) failed on ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host:.`,
    link: links.adminService,
  },
});
