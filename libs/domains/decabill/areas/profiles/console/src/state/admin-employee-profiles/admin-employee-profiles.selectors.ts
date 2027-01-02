import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { AdminEmployeeProfilesState } from './admin-employee-profiles.reducer';

export const selectAdminEmployeeProfilesState =
  createFeatureSelector<AdminEmployeeProfilesState>('adminEmployeeProfiles');

export const selectAdminEmployeeProfiles = createSelector(selectAdminEmployeeProfilesState, (state) => state.profiles);

export const selectAdminEmployeeProfilesLoading = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.loading,
);

export const selectAdminEmployeeProfilesCreating = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.creating,
);

export const selectAdminEmployeeProfilesUpdating = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.updating,
);

export const selectAdminEmployeeProfilesDeleting = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.deleting,
);

export const selectAdminEmployeeProfilesCustomDataSaving = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.customDataSaving,
);

export const selectAdminEmployeeProfilesError = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.error,
);

export const selectAdminEmployeeProfilesTotal = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.total,
);
export const selectAdminEmployeeProfilesPage = createSelector(selectAdminEmployeeProfilesState, (state) => state.page);
export const selectAdminEmployeeProfilesPageSize = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.pageSize,
);

export const selectAdminEmployeeProfilesMutationError = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.mutationError,
);

export const selectAdminEmployeeProfileConflict = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.conflict,
);

/** Why nothing was saved, so that the dialog stays open. */
export const selectAdminEmployeeProfileRefusal = createSelector(
  selectAdminEmployeeProfilesState,
  (state) => state.mutationError ?? (state.conflict ? 'conflict' : null),
);
