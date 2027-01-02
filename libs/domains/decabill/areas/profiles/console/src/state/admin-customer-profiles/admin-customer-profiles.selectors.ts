import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { AdminCustomerProfilesState } from './admin-customer-profiles.reducer';

export const selectAdminCustomerProfilesState =
  createFeatureSelector<AdminCustomerProfilesState>('adminCustomerProfiles');

export const selectAdminCustomerProfiles = createSelector(selectAdminCustomerProfilesState, (state) => state.profiles);

export const selectAdminCustomerProfilesLoading = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.loading,
);

export const selectAdminCustomerProfilesCreating = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.creating,
);

export const selectAdminCustomerProfilesUpdating = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.updating,
);

export const selectAdminCustomerProfilesDeleting = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.deleting,
);

export const selectAdminCustomerProfilesCustomDataSaving = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.customDataSaving,
);

export const selectAdminCustomerProfilesError = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.error,
);

export const selectAdminCustomerProfileTrustScoreDetail = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.trustScoreDetail,
);

export const selectAdminCustomerProfileTrustScoreLoading = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.trustScoreLoading,
);

export const selectAdminCustomerProfileTrustScoreRefreshing = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.trustScoreRefreshing,
);

export const selectAdminCustomerProfilesTotal = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.total,
);
export const selectAdminCustomerProfilesPage = createSelector(selectAdminCustomerProfilesState, (state) => state.page);
export const selectAdminCustomerProfilesPageSize = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.pageSize,
);

export const selectAdminCustomerProfilesMutationError = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.mutationError,
);

export const selectAdminCustomerProfileConflict = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.conflict,
);

/** Why nothing was saved, so that the dialog stays open. */
export const selectAdminCustomerProfileRefusal = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.mutationError ?? (state.conflict ? 'conflict' : null),
);

export const selectAdminCustomerProfileSavedVersion = createSelector(
  selectAdminCustomerProfilesState,
  (state) => state.savedVersion,
);
