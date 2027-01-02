import { BillingSettingsOverrideEntity } from '@decabill/platform';
import { SETTINGS_ADMIN_SCOPE } from '@decabill/platform-api';
import {
  BILLING_SETTINGS,
  BILLING_SETTINGS_ORDER,
  listBillingSettingCategories,
} from '@forepath/decabill/backend/feature-billing-manager';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { createSettingsArea } from '@forepath/settings';

import { BillingSettingsNotices } from './billing-settings.notices';
import { BillingSettingsPermissions } from './billing-settings.permissions';

/** The settings page of Decabill, with the settings of all tenants. */
export const BILLING_SETTINGS_AREA = createSettingsArea({
  controllerPath: 'admin/billing/settings',
  decorators: [UsersRoles(UserRole.ADMIN), RequireScopes(SETTINGS_ADMIN_SCOPE)],
  scope: SETTINGS_ADMIN_SCOPE,
  catalog: {
    definitions: BILLING_SETTINGS,
    listCategories: listBillingSettingCategories,
    order: BILLING_SETTINGS_ORDER,
  },
  table: { entity: BillingSettingsOverrideEntity, hasTenants: true },
  permissions: BillingSettingsPermissions,
  notices: BillingSettingsNotices,
});
