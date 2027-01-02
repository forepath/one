import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ANTIVIRUS_FEATURE_KEY } from '../../constants/antivirus.constants';

import type { AntivirusState } from './antivirus.reducer';

export const selectAntivirusState = createFeatureSelector<AntivirusState>(ANTIVIRUS_FEATURE_KEY);

export const selectAntivirusSubscriptionId = createSelector(selectAntivirusState, (state) => state.subscriptionId);
export const selectAntivirusItemId = createSelector(selectAntivirusState, (state) => state.itemId);
export const selectAntivirusAdminMode = createSelector(selectAntivirusState, (state) => state.adminMode);
export const selectAntivirusOverview = createSelector(selectAntivirusState, (state) => state.overview);
export const selectAntivirusSelection = createSelector(selectAntivirusState, (state) => state.selection);
export const selectAntivirusScan = createSelector(selectAntivirusState, (state) => state.scan);
export const selectAntivirusQuarantine = createSelector(selectAntivirusState, (state) => state.quarantine);
export const selectAntivirusLoadingOverview = createSelector(selectAntivirusState, (state) => state.loadingOverview);
export const selectAntivirusLoadingScan = createSelector(selectAntivirusState, (state) => state.loadingScan);
export const selectAntivirusLoadingQuarantine = createSelector(
  selectAntivirusState,
  (state) => state.loadingQuarantine,
);
export const selectAntivirusPendingKey = createSelector(selectAntivirusState, (state) => state.pendingKey);
export const selectAntivirusActionError = createSelector(selectAntivirusState, (state) => state.actionError);
export const selectAntivirusSectionError = createSelector(selectAntivirusState, (state) => state.sectionError);
export const selectAntivirusNotice = createSelector(selectAntivirusState, (state) => state.notice);
export const selectAntivirusError = createSelector(selectAntivirusState, (state) => state.error);
/** ClamAV is being installed or removed (started here or reported by the server). */
export const selectAntivirusSetupRunning = createSelector(
  selectAntivirusState,
  (state) => state.setupStarted || state.overview?.status.installing === true,
);
/** A scan runs on the server (the overview keeps polling). */
export const selectAntivirusScanRunning = createSelector(
  selectAntivirusOverview,
  (overview) => overview?.scans.some((scan) => scan.status === 'running') ?? false,
);
