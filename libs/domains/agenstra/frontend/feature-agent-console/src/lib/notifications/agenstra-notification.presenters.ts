import { PROVIDER_LABELS } from '@agenstra/notifications-api';
import type { NotificationPresenterSet } from '@forepath/shared/frontend/feature-notification-center';

import { agentTasksPresenters } from './agent-tasks/agent-tasks.presenters';
import { chatPresenters } from './chat/chat.presenters';
import { connectionsPresenters } from './connections/connections.presenters';
import { contextImportPresenters } from './context-import/context-import.presenters';
import { deploymentsPresenters } from './deployments/deployments.presenters';
import { egressPresenters } from './egress/egress.presenters';
import { graphsPresenters } from './graphs/graphs.presenters';
import { platformPresenters } from './platform/platform.presenters';
import { provisioningPresenters } from './provisioning/provisioning.presenters';
import { ticketsPresenters } from './tickets/tickets.presenters';
import { workspacesPresenters } from './workspaces/workspaces.presenters';

/** Words and links of the notices, until each area registers its own. */
export function agenstraNotificationPresenters(): NotificationPresenterSet {
  return {
    sources: PROVIDER_LABELS,
    types: {
      ...agentTasksPresenters(),
      ...chatPresenters(),
      ...connectionsPresenters(),
      ...contextImportPresenters(),
      ...deploymentsPresenters(),
      ...egressPresenters(),
      ...graphsPresenters(),
      ...platformPresenters(),
      ...provisioningPresenters(),
      ...ticketsPresenters(),
      ...workspacesPresenters(),
    },
  };
}
