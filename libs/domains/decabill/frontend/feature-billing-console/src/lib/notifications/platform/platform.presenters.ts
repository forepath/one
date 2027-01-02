import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import { toLink } from '../notification-texts.utils';

export const platformPresenters = (): DecabillNotificationPresenters => ({
  'application.dependency_health_changed': {
    title: $localize`:@@decabillNotifications-dependencyHealthTitle:Platform status changed`,
    message: (event) =>
      $localize`:@@decabillNotifications-dependencyHealthMessage:${notificationParam(event, 'dependency')}:dependency: of ${notificationParam(event, 'serviceName')}:service: is now ${notificationParam(event, 'currentStatus')}:status:.`,
    link: () => toLink(['/updates']),
  },
});
