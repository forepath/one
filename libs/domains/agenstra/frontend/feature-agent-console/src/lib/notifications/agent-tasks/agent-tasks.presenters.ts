import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toEnvironment, toWorkspacePage } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const agentTasksPresenters = (): AgenstraNotificationPresenters => ({
  'agent_task_run.completed': {
    title: (event) =>
      notificationParam(event, 'status') === 'failed'
        ? $localize`:@@agenstraNotifications-taskRunFailedTitle:Scheduled task failed`
        : $localize`:@@agenstraNotifications-taskRunSucceededTitle:Task run finished`,
    message: (event) =>
      notificationParam(event, 'status') === 'failed'
        ? $localize`:@@agenstraNotifications-taskRunFailedMessage:A task run failed${workspaceSuffixOf(event)}:workspace:.`
        : $localize`:@@agenstraNotifications-taskRunSucceededMessage:A task run finished successfully${workspaceSuffixOf(event)}:workspace:.`,
    link: toWorkspacePage('tasks'),
  },
  'agent_handoff.delivery_failed': {
    title: $localize`:@@agenstraNotifications-handoffDeliveryFailedTitle:Handoff answer not delivered`,
    message: (event) =>
      $localize`:@@agenstraNotifications-handoffDeliveryFailedMessage:The answer of a handed-off task could not be delivered to the requesting environment${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment('sourceAgentId'),
  },
});
