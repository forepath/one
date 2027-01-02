import {
  AgenstraNotificationsModule,
  CONTROLLER_SETTINGS,
  ControllerSettingsOverrideEntity,
  listControllerSettingCategories,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { createSettingsArea } from '@forepath/settings';

import { ControllerSettingsNotices } from './controller-settings.notices';
import { ControllerSettingsPermissions } from './controller-settings.permissions';

/** The system settings of the agent controller. */
export const CONTROLLER_SETTINGS_AREA = createSettingsArea({
  controllerPath: 'admin/settings',
  decorators: [SignedIn(), RequireScopes('clients:admin')],
  scope: 'clients:admin',
  catalog: { definitions: CONTROLLER_SETTINGS, listCategories: listControllerSettingCategories },
  table: { entity: ControllerSettingsOverrideEntity, hasTenants: false },
  permissions: ControllerSettingsPermissions,
  notices: ControllerSettingsNotices,
  imports: [AgenstraNotificationsModule],
});
