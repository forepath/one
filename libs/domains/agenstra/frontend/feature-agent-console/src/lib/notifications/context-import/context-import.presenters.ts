import { notificationParam } from '@forepath/shared/frontend/feature-notification-center';

import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toLink } from '../notification-links.utils';
import { workspaceSuffixOf } from '../notification-texts.utils';

export const contextImportPresenters = (): AgenstraNotificationPresenters => ({
  'import_config.run_failed': {
    title: $localize`:@@agenstraNotifications-importFailedTitle:Import failed`,
    message: (event) =>
      $localize`:@@agenstraNotifications-importFailedMessage:An import from ${notificationParam(event, 'provider')}:provider:${workspaceSuffixOf(event)}:workspace: failed.`,
    link: () => toLink(['/connections', 'atlassian']),
  },
  'import_config.run_completed': {
    title: $localize`:@@agenstraNotifications-importRecoveredTitle:Import working again`,
    message: (event) =>
      $localize`:@@agenstraNotifications-importRecoveredMessage:The import from ${notificationParam(event, 'provider')}:provider:${workspaceSuffixOf(event)}:workspace: completed again.`,
    link: () => toLink(['/connections', 'atlassian']),
  },
});
