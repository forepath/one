import type { InterconnectMutationType } from '../types/interconnect-mutations.types';
import type { InterconnectDetailTab } from '../types/interconnect-views.types';

/** Catalog key, module key and service tab id of the first-party Interconnect add-on. */
export const INTERCONNECT_MODULE_KEY = 'interconnect';
export const INTERCONNECT_TAB_ID = 'interconnect';

/** Navigation entry id of the customer and admin "Networks" pages (`/addons/networks`, `/administration/extensions/networks`). */
export const INTERCONNECT_NETWORKS_PAGE_ID = 'networks';

/** NgRx feature key of the Interconnect slice (registered by the contributor UI module). */
export const INTERCONNECT_FEATURE_KEY = 'interconnect';

/** Route data flag of the admin pages (same components, admin endpoints). */
export const INTERCONNECT_ADMIN_ROUTE_DATA_KEY = 'interconnectAdmin';

export const INTERCONNECT_DETAIL_TABS: readonly InterconnectDetailTab[] = [
  'members',
  'links',
  'subnets',
  'policy',
  'routing',
  'peerings',
  'history',
];

/** Writes whose result a tab shows itself (config download, invitation token, pre-shared key): no generic toast. */
export const SELF_REPORTED: ReadonlySet<InterconnectMutationType> = new Set([
  'addExternalMember',
  'createPeering',
  'rotatePsk',
  'deleteNetwork',
  'createNetwork',
]);

/** Most networks the admin list loads at once (searched in the browser). */
export const ADMIN_LIST_LIMIT = 200;
