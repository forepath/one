import type { InstalledPackage } from '@forepath/packages-api';
import { createReducer, on } from '@ngrx/store';

import { PackagesActions } from './packages.actions';

export const PACKAGES_STATE = 'packages';

export interface PackagesState {
  packages: InstalledPackage[] | null;
  isConfirming: boolean;
  error: string | null;
}

export const INITIAL_PACKAGES_STATE: PackagesState = { packages: null, isConfirming: false, error: null };

export const packagesReducer = createReducer<PackagesState>(
  INITIAL_PACKAGES_STATE,
  on(PackagesActions.loadPackagesSuccess, (state, { packages }) => ({ ...state, packages, error: null })),
  on(PackagesActions.loadPackagesFailure, (state, { error }) => ({ ...state, error })),
  on(PackagesActions.confirmPackage, (state) => ({ ...state, isConfirming: true })),
  on(PackagesActions.confirmPackageSuccess, PackagesActions.confirmPackageFailure, (state) => ({
    ...state,
    isConfirming: false,
  })),
);
