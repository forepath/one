import { createAction, props } from '@ngrx/store';

import type { AlertListKind, AlertListRequest, AlertMutation } from '../../types/alert-manager-state.types';
import type { AlertChannel, AlertServiceOverview, AlertServiceRef } from '../../types/alert-manager.types';

export const enterAlertService = createAction(
  '[Alerts] Enter Service',
  props<{ service: AlertServiceRef; adminMode: boolean }>(),
);

export const loadAlertOverview = createAction('[Alerts] Load Overview');
export const loadAlertOverviewSuccess = createAction(
  '[Alerts] Load Overview Success',
  props<{ overview: AlertServiceOverview }>(),
);
export const loadAlertOverviewFailure = createAction('[Alerts] Load Overview Failure', props<{ error: string }>());

export const loadAlertList = createAction('[Alerts] Load List', props<{ request: AlertListRequest }>());
export const loadAlertListSuccess = createAction(
  '[Alerts] Load List Success',
  props<{ kind: AlertListKind; items: readonly unknown[]; total: number }>(),
);
export const loadAlertListFailure = createAction(
  '[Alerts] Load List Failure',
  props<{ kind: AlertListKind; error: string }>(),
);
/** Empties lists and ends their requests. */
export const clearAlertLists = createAction('[Alerts] Clear Lists', props<{ kinds: readonly AlertListKind[] }>());

export const runAlertMutation = createAction(
  '[Alerts] Run Mutation',
  props<{ requestId: number; mutation: AlertMutation; adminMode: boolean }>(),
);
export const runAlertMutationSuccess = createAction(
  '[Alerts] Run Mutation Success',
  props<{ requestId: number; channel: AlertChannel | null }>(),
);
export const runAlertMutationFailure = createAction(
  '[Alerts] Run Mutation Failure',
  props<{ requestId: number; error: string }>(),
);
/** The view has read the outcome, which can hold a secret. */
export const clearAlertOutcome = createAction('[Alerts] Clear Outcome', props<{ requestId: number }>());

export const clearAlertManager = createAction('[Alerts] Clear');
