import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toWorkspacePage } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const deploymentsPresenters = (): AgenstraNotificationPresenters => ({
  'deployment_run.completed': {
    title: (event) => {
      switch (notificationParam(event, 'conclusion')) {
        case 'success':
          return $localize`:@@agenstraNotifications-deploymentSucceededTitle:Pipeline run succeeded`;
        case 'failure':
        case 'timed_out':
          return $localize`:@@agenstraNotifications-deploymentFailedTitle:Pipeline run failed`;
        case 'cancelled':
          return $localize`:@@agenstraNotifications-deploymentCancelledTitle:Pipeline run cancelled`;
        default:
          return $localize`:@@agenstraNotifications-deploymentCompletedTitle:Pipeline run finished`;
      }
    },
    message: (event) =>
      $localize`:@@agenstraNotifications-deploymentCompletedMessage:${notificationParam(event, 'workflowName') || notificationParam(event, 'workflowId')}:workflow:${workspaceSuffixOf(event)}:workspace: finished (${notificationParam(event, 'conclusion') || notificationParam(event, 'status')}:conclusion:).`,
    link: toWorkspacePage('pipelines'),
  },
});
