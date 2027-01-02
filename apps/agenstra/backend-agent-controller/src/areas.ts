import { IN_APP_NOTICE_SOURCE, IN_APP_RECIPIENT_SOURCE, IN_APP_VIEWER_SOURCE } from '@agenstra/notifications-api';
import notificationsArea, { assertNotificationAdmin, notificationUserIdOf } from '@agenstra/notifications-controller';
import provisioningArea from '@agenstra/provisioning-controller';
import workspacesArea from '@agenstra/workspaces-controller';
import {
  AGENSTRA_NOTIFICATION_EVENTS,
  AGENSTRA_SEARCH_INDEX_MAPPINGS,
  AREAS_WITH_WORKSPACE_HOOKS,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { createNotificationDeliveryArea } from '@forepath/notification-delivery';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { createSearchIndexArea } from '@forepath/search-index';
import type { Registration } from '@forepath/shared/backend/util-contributors';

import { CONTROLLER_SETTINGS_AREA } from './settings/controller-settings.area';

/**
 * Business areas of the agent controller that are libraries of their own. The others are still part of the feature
 * library, also the jobs that fill the search index: they have settings and events of their own.
 */
export const AREAS: readonly Registration[] = [
  CONTROLLER_SETTINGS_AREA,
  notificationsArea,
  createNotificationDeliveryArea({
    applicationId: 'agenstra',
    scopeMode: 'instance',
    controllerPath: 'admin/webhooks',
    eventCatalog: AGENSTRA_NOTIFICATION_EVENTS,
    resolveScopeKey: () => INSTANCE_SCOPE_KEY,
    assertAdmin: assertNotificationAdmin,
    userIdOf: notificationUserIdOf,
    recipients: IN_APP_RECIPIENT_SOURCE,
    viewers: IN_APP_VIEWER_SOURCE,
    notices: IN_APP_NOTICE_SOURCE,
  }),
  createSearchIndexArea({ mappings: AGENSTRA_SEARCH_INDEX_MAPPINGS }),
  workspacesArea,
  provisioningArea,
  ...AREAS_WITH_WORKSPACE_HOOKS,
];
