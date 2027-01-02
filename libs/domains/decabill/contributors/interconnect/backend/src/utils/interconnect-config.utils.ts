import type { SubscriptionAddonRecord } from '@forepath/decabill/backend/util-contributor-host';

import {
  INTERCONNECT_CONFIG_CUSTOMER_ACCESS,
  INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION,
  INTERCONNECT_MODULE_KEY,
} from '../constants/interconnect.constants';
import type { InterconnectAddonConfig } from '../types/interconnect-access.types';
import type { InterconnectCustomerAccess } from '../types/interconnect-model.types';

/** The active Interconnect add-on row of a subscription, if any. */
export function findInterconnectRow(rows: readonly SubscriptionAddonRecord[]): SubscriptionAddonRecord | undefined {
  return rows.find(
    (row) =>
      row.status === 'active' &&
      row.addon?.implementationType === 'module' &&
      row.addon.moduleKey === INTERCONNECT_MODULE_KEY,
  );
}

export function resolveInterconnectConfig(
  defaults: Record<string, string> | null | undefined,
): InterconnectAddonConfig {
  const values = defaults ?? {};
  const access = values[INTERCONNECT_CONFIG_CUSTOMER_ACCESS]?.trim().toLowerCase();

  return {
    customerAccess: access === 'read' ? 'read' : 'write',
    uninstallOnDeactivation: ['true', '1', 'yes'].includes(
      values[INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION]?.trim().toLowerCase() ?? '',
    ),
  };
}

/** The strictest access of several Interconnect add-ons (any `read` makes the customer read-only). */
export function strictestInterconnectAccess(
  defaults: readonly (Record<string, string> | null | undefined)[],
): InterconnectCustomerAccess {
  return defaults.some((entry) => resolveInterconnectConfig(entry).customerAccess === 'read') ? 'read' : 'write';
}
