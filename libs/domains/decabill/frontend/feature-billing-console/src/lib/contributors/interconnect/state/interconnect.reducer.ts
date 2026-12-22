import { createReducer, on } from '@ngrx/store';

import type { InterconnectAdminNetworkQuery, InterconnectMutationResult } from '../interconnect.service';
import type {
  InterconnectChange,
  InterconnectMutation,
  InterconnectMutationType,
  InterconnectNetworkDetail,
  InterconnectNetworkList,
  InterconnectNetworkSection,
  InterconnectPeering,
  InterconnectPolicy,
  InterconnectRouting,
  InterconnectServiceOverview,
} from '../interconnect.types';

import {
  clearInterconnect,
  clearInterconnectFeedback,
  closeInterconnectNetwork,
  enterInterconnectNetworks,
  enterInterconnectService,
  leaveInterconnectService,
  loadInterconnectNetwork,
  loadInterconnectNetworkFailure,
  loadInterconnectNetworks,
  loadInterconnectNetworksFailure,
  loadInterconnectNetworksSuccess,
  loadInterconnectNetworkSuccess,
  loadInterconnectSection,
  loadInterconnectSectionFailure,
  loadInterconnectSectionSuccess,
  loadInterconnectServiceOverview,
  loadInterconnectServiceOverviewFailure,
  loadInterconnectServiceOverviewSuccess,
  openInterconnectNetwork,
  runInterconnectMutation,
  runInterconnectMutationFailure,
  runInterconnectMutationSuccess,
  type InterconnectMutationContext,
} from './interconnect.actions';

export interface InterconnectSections {
  policy: InterconnectPolicy | null;
  routing: InterconnectRouting | null;
  peerings: InterconnectPeering[] | null;
  history: InterconnectChange[] | null;
}

export interface InterconnectServiceState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  overview: InterconnectServiceOverview | null;
  loading: boolean;
  error: string | null;
}

export interface InterconnectState {
  /** Admin endpoints for the networks pages (list + detail). */
  adminMode: boolean;
  query: InterconnectAdminNetworkQuery;
  list: InterconnectNetworkList | null;
  listLoading: boolean;
  listError: string | null;
  networkId: string | null;
  detail: InterconnectNetworkDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  sections: InterconnectSections;
  sectionLoading: Record<InterconnectNetworkSection, boolean>;
  sectionErrors: Partial<Record<InterconnectNetworkSection, string>>;
  service: InterconnectServiceState;
  /** Write in flight (one at a time). */
  pending: InterconnectMutationType | null;
  pendingContext: InterconnectMutationContext | null;
  /** Error of the last write (toast). */
  actionError: string | null;
  /** Result of the last successful write (toast, token dialog, external config dialog, navigation). */
  lastResult: { mutation: InterconnectMutation; result: InterconnectMutationResult } | null;
}

const emptySections: InterconnectSections = { policy: null, routing: null, peerings: null, history: null };
const idleSections: Record<InterconnectNetworkSection, boolean> = {
  policy: false,
  routing: false,
  peerings: false,
  history: false,
};
const initialServiceState: InterconnectServiceState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  overview: null,
  loading: false,
  error: null,
};

export const initialInterconnectState: InterconnectState = {
  adminMode: false,
  query: {},
  list: null,
  listLoading: false,
  listError: null,
  networkId: null,
  detail: null,
  detailLoading: false,
  detailError: null,
  sections: emptySections,
  sectionLoading: idleSections,
  sectionErrors: {},
  service: initialServiceState,
  pending: null,
  pendingContext: null,
  actionError: null,
  lastResult: null,
};

export const interconnectReducer = createReducer(
  initialInterconnectState,
  on(enterInterconnectNetworks, (state, { adminMode, query }) => ({
    ...state,
    // Switching between the customer and the admin area drops the other area's data.
    ...(state.adminMode !== adminMode
      ? { list: null, networkId: null, detail: null, sections: emptySections, sectionErrors: {} }
      : {}),
    adminMode,
    query: query ?? {},
  })),
  on(loadInterconnectNetworks, (state, { silent, query }) => ({
    ...state,
    query: query ?? state.query,
    listLoading: !silent || !state.list,
    listError: silent ? state.listError : null,
  })),
  on(loadInterconnectNetworksSuccess, (state, { list }) => ({ ...state, list, listLoading: false, listError: null })),
  on(loadInterconnectNetworksFailure, (state, { error }) => ({ ...state, listLoading: false, listError: error })),
  on(openInterconnectNetwork, (state, { networkId, adminMode }) =>
    state.networkId === networkId && state.adminMode === adminMode
      ? state
      : {
          ...state,
          adminMode,
          networkId,
          detail: null,
          detailError: null,
          sections: emptySections,
          sectionLoading: idleSections,
          sectionErrors: {},
        },
  ),
  on(loadInterconnectNetwork, (state, { silent }) => ({
    ...state,
    detailLoading: !silent || !state.detail,
    detailError: silent ? state.detailError : null,
  })),
  on(loadInterconnectNetworkSuccess, (state, { detail }) =>
    detail.id === state.networkId ? { ...state, detail, detailLoading: false, detailError: null } : state,
  ),
  on(loadInterconnectNetworkFailure, (state, { error }) => ({ ...state, detailLoading: false, detailError: error })),
  on(closeInterconnectNetwork, (state) => ({
    ...state,
    networkId: null,
    detail: null,
    detailError: null,
    sections: emptySections,
    sectionLoading: idleSections,
    sectionErrors: {},
  })),
  on(loadInterconnectSection, (state, { section, silent }) => ({
    ...state,
    sectionLoading: { ...state.sectionLoading, [section]: !silent || !state.sections[section] },
    sectionErrors: silent ? state.sectionErrors : { ...state.sectionErrors, [section]: undefined },
  })),
  on(loadInterconnectSectionSuccess, (state, action) => ({
    ...state,
    sections: { ...state.sections, [action.section]: action.data },
    sectionLoading: { ...state.sectionLoading, [action.section]: false },
    sectionErrors: { ...state.sectionErrors, [action.section]: undefined },
  })),
  on(loadInterconnectSectionFailure, (state, { section, error }) => ({
    ...state,
    sectionLoading: { ...state.sectionLoading, [section]: false },
    sectionErrors: { ...state.sectionErrors, [section]: error },
  })),
  on(enterInterconnectService, (state, { subscriptionId, itemId, adminMode }) => ({
    ...state,
    service: { ...initialServiceState, subscriptionId, itemId, adminMode: adminMode ?? false },
  })),
  on(loadInterconnectServiceOverview, (state, { silent }) => ({
    ...state,
    service: {
      ...state.service,
      loading: !silent || !state.service.overview,
      error: silent ? state.service.error : null,
    },
  })),
  on(loadInterconnectServiceOverviewSuccess, (state, { overview }) =>
    overview.itemId === state.service.itemId
      ? { ...state, service: { ...state.service, overview, loading: false, error: null } }
      : state,
  ),
  on(loadInterconnectServiceOverviewFailure, (state, { error }) => ({
    ...state,
    service: { ...state.service, loading: false, error },
  })),
  on(leaveInterconnectService, (state) => ({ ...state, service: initialServiceState })),
  on(runInterconnectMutation, (state, { mutation, context }) => ({
    ...state,
    pending: mutation.type,
    pendingContext: context ?? 'network',
    actionError: null,
    lastResult: null,
  })),
  on(runInterconnectMutationSuccess, (state, { mutation, result }) => {
    const next: InterconnectState = { ...state, pending: null, pendingContext: null, lastResult: { mutation, result } };

    if (mutation.type === 'serviceRefresh' && result && 'memberships' in result) {
      return result.itemId === state.service.itemId
        ? { ...next, service: { ...state.service, overview: result, error: null } }
        : next;
    }

    if (mutation.type === 'deleteNetwork' && mutation.networkId === state.networkId) {
      return { ...next, networkId: null, detail: null, sections: emptySections };
    }

    if ((mutation.type === 'createNetwork' || mutation.type === 'updateNetwork') && result && 'members' in result) {
      return result.id === state.networkId ? { ...next, detail: result } : next;
    }

    if (mutation.type === 'replacePolicy' && result && 'rules' in result) {
      return { ...next, sections: { ...state.sections, policy: result } };
    }

    if (mutation.type === 'updateRouting' && result && 'bgpPeers' in result) {
      return { ...next, sections: { ...state.sections, routing: result } };
    }

    return next;
  }),
  on(runInterconnectMutationFailure, (state, { error }) => ({
    ...state,
    pending: null,
    pendingContext: null,
    actionError: error,
  })),
  on(clearInterconnectFeedback, (state) => ({ ...state, actionError: null, lastResult: null })),
  on(clearInterconnect, () => initialInterconnectState),
);
