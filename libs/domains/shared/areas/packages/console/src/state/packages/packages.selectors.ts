import { createFeatureSelector, createSelector } from '@ngrx/store';

import { PACKAGES_STATE, type PackagesState } from './packages.reducer';

const selectPackagesState = createFeatureSelector<PackagesState>(PACKAGES_STATE);

export const selectPackages = createSelector(selectPackagesState, ({ packages }) => packages);
export const selectIsConfirming = createSelector(selectPackagesState, ({ isConfirming }) => isConfirming);
export const selectPackagesError = createSelector(selectPackagesState, ({ error }) => error);
/** How many packages an administrator should look at. */
export const selectUnconfirmedCount = createSelector(
  selectPackages,
  (packages) => packages?.filter(({ needsConfirmation }) => needsConfirmation).length ?? 0,
);
