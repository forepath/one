import {
  INTERCONNECT_CONFIG_CUSTOMER_ACCESS,
  INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION,
  type InterconnectCustomerAccess,
} from '../constants/interconnect.constants';

/** Catalog add-on settings of Interconnect (admin defaults only; order-time values are never trusted). */
export interface InterconnectAddonConfig {
  customerAccess: InterconnectCustomerAccess;
  uninstallOnDeactivation: boolean;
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
