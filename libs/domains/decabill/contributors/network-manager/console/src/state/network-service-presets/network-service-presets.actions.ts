import { createAction, props } from '@ngrx/store';

import type { NetworkPresetKind, NetworkServicePresets, NetworkServiceRef } from '../../types/network-presets.types';
import type { NetworkServicePresetChange, NetworkServicePresetOutcome } from '../../types/network-state.types';

export const enterNetworkServicePresets = createAction(
  '[Network Service Presets] Enter',
  props<{ ref: NetworkServiceRef; kind: NetworkPresetKind }>(),
);
export const clearNetworkServicePresets = createAction('[Network Service Presets] Clear');

/** Reads the presets of the service (`silent`: triggered by the console itself, without the loading state). */
export const loadNetworkServicePresets = createAction('[Network Service Presets] Load', props<{ silent?: boolean }>());
export const loadNetworkServicePresetsSuccess = createAction(
  '[Network Service Presets] Load Success',
  props<{ data: NetworkServicePresets }>(),
);
export const loadNetworkServicePresetsFailure = createAction(
  '[Network Service Presets] Load Failure',
  props<{ error: string; silent?: boolean }>(),
);

export const changeNetworkServicePreset = createAction(
  '[Network Service Presets] Change',
  props<{ change: NetworkServicePresetChange }>(),
);
export const changeNetworkServicePresetSuccess = createAction(
  '[Network Service Presets] Change Success',
  props<{ outcome: NetworkServicePresetOutcome }>(),
);
export const changeNetworkServicePresetFailure = createAction(
  '[Network Service Presets] Change Failure',
  props<{ changeType: NetworkServicePresetChange['type']; error: string }>(),
);

/** The page has shown how the last change ended. */
export const dismissNetworkServicePresetOutcome = createAction('[Network Service Presets] Dismiss Outcome');
