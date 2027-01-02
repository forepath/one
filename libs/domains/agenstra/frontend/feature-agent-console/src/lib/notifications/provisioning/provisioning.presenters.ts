import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toLink } from '../notification-links.utils';

export const provisioningPresenters = (): AgenstraNotificationPresenters => ({
  'client.deprovision_failed': {
    title: $localize`:@@agenstraNotifications-deprovisionFailedTitle:Server not deleted`,
    message: (event) =>
      $localize`:@@agenstraNotifications-deprovisionFailedMessage:The server ${notificationParam(event, 'serverId')}:server: of a deleted workspace could not be deleted at ${notificationParam(event, 'providerType')}:provider:. Remove it there to stop costs.`,
    link: () => toLink(['/clients']),
  },
});
