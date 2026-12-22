import { createAction, props } from '@ngrx/store';

import type { InterconnectAdminNetworkQuery, InterconnectMutationResult } from '../interconnect.service';
import type {
  InterconnectChange,
  InterconnectMutation,
  InterconnectNetworkDetail,
  InterconnectNetworkList,
  InterconnectNetworkSection,
  InterconnectPeering,
  InterconnectPolicy,
  InterconnectRouting,
  InterconnectServiceOverview,
} from '../interconnect.types';

// ---- networks list (pages) ----

/** Opens the networks area (customer or admin endpoints). */
export const enterInterconnectNetworks = createAction(
  '[Interconnect] Enter Networks',
  props<{ adminMode: boolean; query?: InterconnectAdminNetworkQuery }>(),
);
export const loadInterconnectNetworks = createAction(
  '[Interconnect] Load Networks',
  props<{ silent?: boolean; query?: InterconnectAdminNetworkQuery }>(),
);
export const loadInterconnectNetworksSuccess = createAction(
  '[Interconnect] Load Networks Success',
  props<{ list: InterconnectNetworkList }>(),
);
export const loadInterconnectNetworksFailure = createAction(
  '[Interconnect] Load Networks Failure',
  props<{ error: string }>(),
);

// ---- network detail ----

export const openInterconnectNetwork = createAction(
  '[Interconnect] Open Network',
  props<{ networkId: string; adminMode: boolean }>(),
);
export const loadInterconnectNetwork = createAction('[Interconnect] Load Network', props<{ silent?: boolean }>());
export const loadInterconnectNetworkSuccess = createAction(
  '[Interconnect] Load Network Success',
  props<{ detail: InterconnectNetworkDetail }>(),
);
export const loadInterconnectNetworkFailure = createAction(
  '[Interconnect] Load Network Failure',
  props<{ error: string }>(),
);
export const closeInterconnectNetwork = createAction('[Interconnect] Close Network');

/** One tab of the detail that is loaded on its own (policy, routing, peerings, history). */
export const loadInterconnectSection = createAction(
  '[Interconnect] Load Section',
  props<{ section: InterconnectNetworkSection; silent?: boolean }>(),
);
export const loadInterconnectSectionSuccess = createAction(
  '[Interconnect] Load Section Success',
  props<
    | { section: 'policy'; data: InterconnectPolicy }
    | { section: 'routing'; data: InterconnectRouting }
    | { section: 'peerings'; data: InterconnectPeering[] }
    | { section: 'history'; data: InterconnectChange[] }
  >(),
);
export const loadInterconnectSectionFailure = createAction(
  '[Interconnect] Load Section Failure',
  props<{ section: InterconnectNetworkSection; error: string }>(),
);

// ---- service tab ----

export const enterInterconnectService = createAction(
  '[Interconnect] Enter Service',
  props<{ subscriptionId: string; itemId: string; adminMode?: boolean }>(),
);
export const loadInterconnectServiceOverview = createAction(
  '[Interconnect] Load Service Overview',
  props<{ silent?: boolean }>(),
);
export const loadInterconnectServiceOverviewSuccess = createAction(
  '[Interconnect] Load Service Overview Success',
  props<{ overview: InterconnectServiceOverview }>(),
);
export const loadInterconnectServiceOverviewFailure = createAction(
  '[Interconnect] Load Service Overview Failure',
  props<{ error: string }>(),
);
export const leaveInterconnectService = createAction('[Interconnect] Leave Service');

// ---- writes ----

/** Where a write comes from: the networks pages (page admin mode) or the service tab (tab admin mode). */
export type InterconnectMutationContext = 'network' | 'service';

/** One write (networks, members, links, subnets, policy, routing, peerings, service refresh / retry). */
export const runInterconnectMutation = createAction(
  '[Interconnect] Run Mutation',
  props<{ mutation: InterconnectMutation; context?: InterconnectMutationContext }>(),
);
export const runInterconnectMutationSuccess = createAction(
  '[Interconnect] Run Mutation Success',
  props<{ mutation: InterconnectMutation; context: InterconnectMutationContext; result: InterconnectMutationResult }>(),
);
export const runInterconnectMutationFailure = createAction(
  '[Interconnect] Run Mutation Failure',
  props<{ mutation: InterconnectMutation; context: InterconnectMutationContext; error: string }>(),
);
/** Clears the last result / error once the console consumed it (toast, token dialog, config dialog). */
export const clearInterconnectFeedback = createAction('[Interconnect] Clear Feedback');

export const clearInterconnect = createAction('[Interconnect] Clear');
