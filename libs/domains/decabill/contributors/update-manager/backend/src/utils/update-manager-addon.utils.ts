import type { SubscriptionAddonRecord } from '@forepath/decabill/backend/util-contributor-host';

import { UPDATE_MANAGER_MODULE_KEY } from '../constants/update-manager.constants';

/** Whether one of the add-ons of a subscription is this one, and it is active. */
export function hasActiveUpdateManager(rows: readonly SubscriptionAddonRecord[]): boolean {
  return rows.some(
    (row) =>
      row.status === 'active' &&
      row.addon?.implementationType === 'module' &&
      row.addon.moduleKey === UPDATE_MANAGER_MODULE_KEY,
  );
}
