import { createAction, props } from '@ngrx/store';

import type { ContributorNavigationResponse } from '../../types/contributor-navigation.types';

export const loadContributorNavigation = createAction('[Contributor Navigation] Load');
export const loadContributorNavigationSuccess = createAction(
  '[Contributor Navigation] Load Success',
  props<{ navigation: ContributorNavigationResponse }>(),
);
export const loadContributorNavigationFailure = createAction(
  '[Contributor Navigation] Load Failure',
  props<{ error: string }>(),
);
/** Signed out: no add-on entries until the next load. */
export const clearContributorNavigation = createAction('[Contributor Navigation] Clear');
