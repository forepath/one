import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toLink } from '../notification-links.utils';

export const connectionsPresenters = (): AgenstraNotificationPresenters => ({
  'connection.test_failed': {
    title: $localize`:@@agenstraNotifications-connectionTestFailedTitle:Connection test failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-connectionTestFailedMessage:The connection to ${notificationParam(event, 'provider')}:provider: could not be verified.`,
    link: (event) =>
      notificationParam(event, 'kind') === 'atlassian'
        ? toLink(['/connections', 'atlassian'])
        : toLink(['/connections', 'deployments']),
  },
});
