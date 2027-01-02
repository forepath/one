import { notificationNumberParam, notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { DecabillNotificationPresenters } from '../decabill-notification.types';
import { toLink } from '../notification-texts.utils';

export const spoolerPresenters = (): DecabillNotificationPresenters => ({
  'spool_job.failed': {
    title: $localize`:@@decabillNotifications-spoolJobFailedTitle:Spooler job failed`,
    message: (event) =>
      $localize`:@@decabillNotifications-spoolJobFailedMessage:A spooler job (${notificationParam(event, 'kind')}:kind:) failed after ${notificationNumberParam(event, 'attempts')}:attempts: attempts.`,
    link: () => toLink(['/administration/spooler']),
  },
});
