import { createAction, props } from '@ngrx/store';

import type { NetworkPreset, NetworkPresetKind } from '../../types/network-presets.types';
import type { NetworkPresetChange, NetworkPresetFailure } from '../../types/network-state.types';

export const enterNetworkPresets = createAction(
  '[Network Presets] Enter',
  props<{ kind: NetworkPresetKind; adminMode: boolean }>(),
);
export const clearNetworkPresets = createAction('[Network Presets] Clear');

/** Reads the presets (`silent`: triggered by the console itself, without the loading state). */
export const loadNetworkPresets = createAction('[Network Presets] Load', props<{ silent?: boolean }>());
export const loadNetworkPresetsSuccess = createAction(
  '[Network Presets] Load Success',
  props<{ presets: NetworkPreset[] }>(),
);
export const loadNetworkPresetsFailure = createAction(
  '[Network Presets] Load Failure',
  props<{ error: string; silent?: boolean }>(),
);

export const changeNetworkPreset = createAction('[Network Presets] Change', props<{ change: NetworkPresetChange }>());
export const changeNetworkPresetSuccess = createAction(
  '[Network Presets] Change Success',
  props<{ changeType: NetworkPresetChange['type'] }>(),
);
export const changeNetworkPresetFailure = createAction(
  '[Network Presets] Change Failure',
  props<{ failure: NetworkPresetFailure }>(),
);

/** The page has shown how the last change ended. */
export const dismissNetworkPresetOutcome = createAction('[Network Presets] Dismiss Outcome');
