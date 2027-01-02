import type { AgenstraNotificationPresenters } from '../agenstra-notification.types';
import { toWorkspacePage } from '../notification-links.utils';
import { workspaceNameOf } from '../notification-texts.utils';

export const graphsPresenters = (): AgenstraNotificationPresenters => ({
  'graph.build_failed': {
    title: $localize`:@@agenstraNotifications-graphBuildFailedTitle:Graph not updated`,
    message: (event) =>
      $localize`:@@agenstraNotifications-graphBuildFailedMessage:The graph of ${workspaceNameOf(event)}:workspace: could not be built; the previous graph stays available.`,
    link: toWorkspacePage('graphs'),
  },
});
