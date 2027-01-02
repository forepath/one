import {
  AGENSTRA_NOTICE_RECIPIENTS,
  AGENSTRA_NOTICE_VIEWERS,
  AGENSTRA_NOTICES,
  AGENSTRA_NOTIFICATION_EVENTS,
  AGENSTRA_SEARCH_INDEX_MAPPINGS,
  assertNotificationAdmin,
  notificationUserIdOf,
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
  createNotificationDeliveryArea({
    applicationId: 'agenstra',
    scopeMode: 'instance',
    controllerPath: 'admin/webhooks',
    eventCatalog: AGENSTRA_NOTIFICATION_EVENTS,
    resolveScopeKey: () => INSTANCE_SCOPE_KEY,
    assertAdmin: assertNotificationAdmin,
    userIdOf: notificationUserIdOf,
    recipients: AGENSTRA_NOTICE_RECIPIENTS,
    viewers: AGENSTRA_NOTICE_VIEWERS,
    notices: AGENSTRA_NOTICES,
  }),
  createSearchIndexArea({ mappings: AGENSTRA_SEARCH_INDEX_MAPPINGS }),
];
