import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toEnvironment } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const chatPresenters = (): AgenstraNotificationPresenters => ({
  'chat_plan.executed': {
    title: $localize`:@@agenstraNotifications-planExecutedTitle:Plan executed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-planExecutedMessage:Your plan was executed${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
  'chat_plan.failed': {
    title: $localize`:@@agenstraNotifications-planFailedTitle:Plan failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-planFailedMessage:Your plan could not be completed${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
  'agent.session_failed': {
    title: $localize`:@@agenstraNotifications-sessionFailedTitle:Agent session failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-sessionFailedMessage:The agent session of an environment failed${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
});
