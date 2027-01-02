import type { InterconnectCustomerAccess } from '../types/interconnect-model.types';

/** Catalog addon key, module key and service tab id of the first-party Interconnect add-on. */
export const INTERCONNECT_MODULE_KEY = 'interconnect';
export const INTERCONNECT_ADDON_KEY = 'interconnect';
export const INTERCONNECT_TAB_ID = 'interconnect';
/** Navigation entry id of the customer and admin "Networks" areas. */
export const INTERCONNECT_NAVIGATION_ENTRY_ID = 'networks';
export const INTERCONNECT_NAVIGATION_ICON = 'diagram-3';
export const INTERCONNECT_DISPLAY_NAME = 'Interconnect';

/** Interconnect depends on the Network Manager (firewall openings, forwarding, change pipeline). */
export const INTERCONNECT_REQUIRED_MODULE_KEY = 'network-manager';

/** Node-action purposes (history of the node agent / SSH executions). */
export const INTERCONNECT_PURPOSE = 'interconnect';
export const INTERCONNECT_SETUP_PURPOSE = 'interconnect-setup';

/** Contributor jobs. */
export const INTERCONNECT_RECONCILE_JOB = 'reconcile-interconnect';
export const INTERCONNECT_COLLECT_JOB = 'collect-interconnect';

/** Catalog add-on config fields (admin defaults only; order-time values are never trusted). */
export const INTERCONNECT_CONFIG_CUSTOMER_ACCESS = 'INTERCONNECT_CUSTOMER_ACCESS';
export const INTERCONNECT_CONFIG_UNINSTALL_ON_DEACTIVATION = 'INTERCONNECT_UNINSTALL_ON_DEACTIVATION';
export const INTERCONNECT_CUSTOMER_ACCESS_VALUES = ['write', 'read'] as const;

export const DEFAULT_INTERCONNECT_CUSTOMER_ACCESS: InterconnectCustomerAccess = 'write';

/** Owner module of the Network Manager rows Interconnect creates (owned openings, forwarding). */
export const INTERCONNECT_NM_OWNER_MODULE = INTERCONNECT_MODULE_KEY;
