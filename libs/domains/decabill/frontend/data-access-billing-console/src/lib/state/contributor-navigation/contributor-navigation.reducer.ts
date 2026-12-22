import { createReducer, on } from '@ngrx/store';

import type { ContributorNavigationEntry } from '../../types/contributor-navigation.types';

import {
  clearContributorNavigation,
  loadContributorNavigation,
  loadContributorNavigationFailure,
  loadContributorNavigationSuccess,
} from './contributor-navigation.actions';

export const CONTRIBUTOR_NAVIGATION_FEATURE_KEY = 'contributorNavigation';

export interface ContributorNavigationState {
  customer: ContributorNavigationEntry[];
  admin: ContributorNavigationEntry[];
  /** A load finished at least once (success or failure) since the last clear. */
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

export const initialContributorNavigationState: ContributorNavigationState = {
  customer: [],
  admin: [],
  loaded: false,
  loading: false,
  error: null,
};

export const contributorNavigationReducer = createReducer(
  initialContributorNavigationState,
  on(loadContributorNavigation, (state) => ({ ...state, loading: true, error: null })),
  on(loadContributorNavigationSuccess, (state, { navigation }) => ({
    ...state,
    customer: Array.isArray(navigation?.customer) ? navigation.customer : [],
    admin: Array.isArray(navigation?.admin) ? navigation.admin : [],
    loaded: true,
    loading: false,
  })),
  // Keeps the last known entries: a failed refresh does not empty the sidebar.
  on(loadContributorNavigationFailure, (state, { error }) => ({ ...state, loaded: true, loading: false, error })),
  on(clearContributorNavigation, () => initialContributorNavigationState),
);
