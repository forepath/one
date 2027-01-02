import { createAction, props } from '@ngrx/store';

import type {
  NetworkChangeRequest,
  NetworkChangeResult,
  NetworkManagerOverview,
  NetworkManagerViewRef,
} from '../../types/network-manager.types';

export const enterNetworkManager = createAction(
  '[Network Manager] Enter',
  props<{ subscriptionId: string; itemId: string; adminMode?: boolean }>(),
);

/** Reloads the overview (`silent`: triggered by the console itself, e.g. polling after a change). */
export const loadNetworkOverview = createAction('[Network Manager] Load Overview', props<{ silent?: boolean }>());
export const loadNetworkOverviewSuccess = createAction(
  '[Network Manager] Load Overview Success',
  props<{ overview: NetworkManagerOverview }>(),
);
export const loadNetworkOverviewFailure = createAction(
  '[Network Manager] Load Overview Failure',
  props<{ error: string }>(),
);

export const selectNetworkView = createAction(
  '[Network Manager] Select View',
  props<{ ref: NetworkManagerViewRef | null }>(),
);

/** Installs the tooling in the background (it is removed only when the add-on leaves the service). */
export const runNetworkTooling = createAction('[Network Manager] Run Tooling');
export const runNetworkToolingStarted = createAction('[Network Manager] Run Tooling Started');
export const runNetworkToolingFailure = createAction(
  '[Network Manager] Run Tooling Failure',
  props<{ error: string }>(),
);

/** One commit-confirm change on the server. */
export const applyNetworkChange = createAction(
  '[Network Manager] Apply Change',
  props<{ change: NetworkChangeRequest }>(),
);
export const applyNetworkChangeSuccess = createAction(
  '[Network Manager] Apply Change Success',
  props<{ result: NetworkChangeResult; kind: NetworkChangeRequest['type'] }>(),
);
export const applyNetworkChangeFailure = createAction(
  '[Network Manager] Apply Change Failure',
  props<{ error: string }>(),
);
export const clearNetworkChangeNotice = createAction('[Network Manager] Clear Change Notice');

export const clearNetworkManager = createAction('[Network Manager] Clear');
