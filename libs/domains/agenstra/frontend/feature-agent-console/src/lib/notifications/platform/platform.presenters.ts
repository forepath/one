import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toEnvironment } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const platformPresenters = (): AgenstraNotificationPresenters => ({
  'agent_config.sync_failed': {
    title: $localize`:@@agenstraNotifications-configSyncFailedTitle:Configuration not applied`,
    message: (event) =>
      $localize`:@@agenstraNotifications-configSyncFailedMessage:The agent configuration could not be applied to an environment${workspaceSuffixOf(event)}:workspace:.`,
    link: toEnvironment(),
  },
});
