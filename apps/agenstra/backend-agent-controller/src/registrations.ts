import {
  AGENSTRA_NOTICE_RECIPIENTS,
  AGENSTRA_NOTICE_VIEWERS,
  AGENSTRA_NOTICES,
  AGENSTRA_NOTIFICATION_EVENTS,
  AGENSTRA_SEARCH_INDEX_MAPPINGS,
  assertNotificationAdmin,
  checkControllerRegistrations,
  notificationUserIdOf,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { UserRole, UsersRoles } from '@forepath/identity/backend';
import { createNotificationDeliveryArea } from '@forepath/notification-delivery';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { createPackagesArea } from '@forepath/packages';
import { createSearchIndexArea } from '@forepath/search-index';
import { type ContributorPackages, withProblems } from '@forepath/shared/backend/util-contributor-packages';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { CONTRIBUTORS } from './contributors';
import { ControllerPackagesAccess } from './packages/controller-packages.access';
import { ControllerPackagesModule } from './packages/controller-packages.module';
import { PACKAGES_APPLICATION } from './packages/packages.constants';
import { CONTROLLER_SETTINGS_AREA } from './settings/controller-settings.area';

/** The jobs that fill the index are part of the agent controller: they have settings and events of their own. */
const SEARCH_INDEX_AREA = createSearchIndexArea({ mappings: AGENSTRA_SEARCH_INDEX_MAPPINGS });
const NOTIFICATION_DELIVERY_AREA = createNotificationDeliveryArea({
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
});

/** Areas and contributors that are built in, and those that the operator has installed. */
export function createRegistrations(
  { packages, external }: ContributorPackages = { packages: [], external: [] },
): RegistrationSet {
  const { leftOut } = checkControllerRegistrations(CONTRIBUTORS, external);
  const packagesArea = createPackagesArea({
    controllerPath: 'admin/packages',
    decorators: [UsersRoles(UserRole.ADMIN)],
    application: PACKAGES_APPLICATION,
    packages: withProblems(packages, leftOut),
    access: ControllerPackagesAccess,
    imports: [ControllerPackagesModule],
  });

  return checkControllerRegistrations(
    [...CONTRIBUTORS, CONTROLLER_SETTINGS_AREA, NOTIFICATION_DELIVERY_AREA, SEARCH_INDEX_AREA, packagesArea],
    external,
  );
}
