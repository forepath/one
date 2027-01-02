import { createAction, props } from '@ngrx/store';

import type { NetworkIpsState, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkIpsChange, NetworkIpsOutcome } from '../../types/network-state.types';

export const enterNetworkIps = createAction('[Network IPS] Enter', props<{ ref: NetworkServiceRef }>());
export const clearNetworkIps = createAction('[Network IPS] Clear');

/** Reads state, protections and blocked addresses from the server. */
export const loadNetworkIps = createAction('[Network IPS] Load');
export const loadNetworkIpsSuccess = createAction('[Network IPS] Load Success', props<{ ips: NetworkIpsState }>());
export const loadNetworkIpsFailure = createAction('[Network IPS] Load Failure', props<{ error: string }>());

export const changeNetworkIps = createAction('[Network IPS] Change', props<{ change: NetworkIpsChange }>());
export const changeNetworkIpsSuccess = createAction(
  '[Network IPS] Change Success',
  props<{ outcome: NetworkIpsOutcome }>(),
);
export const changeNetworkIpsFailure = createAction('[Network IPS] Change Failure', props<{ error: string }>());

/** The page has shown how the last change ended. */
export const dismissNetworkIpsOutcome = createAction('[Network IPS] Dismiss Outcome');
