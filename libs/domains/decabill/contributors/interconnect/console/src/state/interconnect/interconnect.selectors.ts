import { createFeatureSelector, createSelector } from '@ngrx/store';

import { INTERCONNECT_FEATURE_KEY } from '../../constants/interconnect.constants';
import type { InterconnectState } from '../../types/interconnect-state.types';

export const selectInterconnectState = createFeatureSelector<InterconnectState>(INTERCONNECT_FEATURE_KEY);

export const selectInterconnectAdminMode = createSelector(selectInterconnectState, (state) => state.adminMode);
export const selectInterconnectQuery = createSelector(selectInterconnectState, (state) => state.query);
export const selectInterconnectList = createSelector(selectInterconnectState, (state) => state.list);
export const selectInterconnectNetworks = createSelector(selectInterconnectList, (list) => list?.items ?? []);
export const selectInterconnectLimits = createSelector(selectInterconnectList, (list) => list?.limits ?? null);
export const selectInterconnectListLoading = createSelector(selectInterconnectState, (state) => state.listLoading);
export const selectInterconnectListError = createSelector(selectInterconnectState, (state) => state.listError);
/** Customer writes are refused (catalog add-on access `read`); admins always write. */
export const selectInterconnectReadOnly = createSelector(
  selectInterconnectState,
  (state) => !state.adminMode && !!(state.list?.readOnly ?? state.detail?.readOnly),
);
export const selectInterconnectNetworkId = createSelector(selectInterconnectState, (state) => state.networkId);
export const selectInterconnectDetail = createSelector(selectInterconnectState, (state) => state.detail);
export const selectInterconnectDetailLoading = createSelector(selectInterconnectState, (state) => state.detailLoading);
export const selectInterconnectDetailError = createSelector(selectInterconnectState, (state) => state.detailError);
export const selectInterconnectSections = createSelector(selectInterconnectState, (state) => state.sections);
export const selectInterconnectSectionLoading = createSelector(
  selectInterconnectState,
  (state) => state.sectionLoading,
);
export const selectInterconnectSectionErrors = createSelector(selectInterconnectState, (state) => state.sectionErrors);
/** The open network itself (name, defaults, delete) can be changed: not read-only (customers), network loaded. */
export const selectInterconnectDetailEditable = createSelector(
  selectInterconnectState,
  (state) => !!state.detail && (state.adminMode || !state.detail.readOnly),
);
/** Writes inside the open network (members, links, policy, ...): also need a service with Interconnect. */
export const selectInterconnectDetailWritable = createSelector(
  selectInterconnectState,
  (state) => !!state.detail && (state.adminMode || (!state.detail.readOnly && !state.detail.serviceRequired)),
);

export const selectInterconnectService = createSelector(selectInterconnectState, (state) => state.service);
export const selectInterconnectServiceOverview = createSelector(
  selectInterconnectService,
  (service) => service.overview,
);
export const selectInterconnectServiceLoading = createSelector(selectInterconnectService, (service) => service.loading);
export const selectInterconnectServiceError = createSelector(selectInterconnectService, (service) => service.error);

export const selectInterconnectPending = createSelector(selectInterconnectState, (state) => state.pending);
export const selectInterconnectActionError = createSelector(selectInterconnectState, (state) => state.actionError);
export const selectInterconnectLastResult = createSelector(selectInterconnectState, (state) => state.lastResult);
