import { createFeatureSelector, createSelector } from '@ngrx/store';

import type { ContributorNavigationArea } from '../../types/contributor-navigation.types';

import { CONTRIBUTOR_NAVIGATION_FEATURE_KEY, type ContributorNavigationState } from './contributor-navigation.reducer';

export const selectContributorNavigationState = createFeatureSelector<ContributorNavigationState>(
  CONTRIBUTOR_NAVIGATION_FEATURE_KEY,
);

export const selectContributorNavigationCustomer = createSelector(
  selectContributorNavigationState,
  (state) => state.customer,
);

export const selectContributorNavigationAdmin = createSelector(
  selectContributorNavigationState,
  (state) => state.admin,
);

export const selectContributorNavigationLoaded = createSelector(
  selectContributorNavigationState,
  (state) => state.loaded,
);

export const selectContributorNavigationLoading = createSelector(
  selectContributorNavigationState,
  (state) => state.loading,
);

/** Whether the backend lists the entry `id` for the user in `area`. */
export const selectContributorNavigationHasEntry = (area: ContributorNavigationArea, id: string) =>
  createSelector(selectContributorNavigationState, (state) => state[area].some((entry) => entry.id === id));
