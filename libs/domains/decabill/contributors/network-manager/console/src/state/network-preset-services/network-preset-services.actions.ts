import { createAction, props } from '@ngrx/store';

import type { NetworkPresetDetail, NetworkPresetService } from '../../types/network-presets.types';
import type { NetworkPresetServicesOutcome } from '../../types/network-state.types';

export const openNetworkPresetServices = createAction(
  '[Network Preset Services] Open',
  props<{ presetId: string; adminMode: boolean }>(),
);
/** The dialog is closed: the rollout is no longer followed. */
export const closeNetworkPresetServices = createAction('[Network Preset Services] Close');

/** Reads the preset with its services, and if wanted the services that it can be applied to. */
export const loadNetworkPresetServices = createAction(
  '[Network Preset Services] Load',
  props<{ withChoice: boolean }>(),
);
export const loadNetworkPresetServicesSuccess = createAction(
  '[Network Preset Services] Load Success',
  props<{ preset: NetworkPresetDetail }>(),
);
export const loadNetworkPresetServicesFailure = createAction(
  '[Network Preset Services] Load Failure',
  props<{ error: string }>(),
);

/** Admins choose whose services a provided preset is applied to. */
export const chooseNetworkPresetCustomer = createAction(
  '[Network Preset Services] Choose Customer',
  props<{ userId: string }>(),
);
export const loadNetworkPresetChoice = createAction(
  '[Network Preset Services] Load Choice',
  props<{ userId?: string }>(),
);
export const loadNetworkPresetChoiceSuccess = createAction(
  '[Network Preset Services] Load Choice Success',
  props<{ services: NetworkPresetService[] }>(),
);

export const assignNetworkPreset = createAction(
  '[Network Preset Services] Assign',
  props<{ services: NetworkPresetService[] }>(),
);
export const resumeNetworkPresetRollout = createAction('[Network Preset Services] Resume Rollout');
export const changeNetworkPresetServicesSuccess = createAction(
  '[Network Preset Services] Change Success',
  props<{ outcome: NetworkPresetServicesOutcome }>(),
);
export const changeNetworkPresetServicesFailure = createAction(
  '[Network Preset Services] Change Failure',
  props<{ error: string }>(),
);

/** The dialog has shown how the last change ended. */
export const dismissNetworkPresetServicesOutcome = createAction('[Network Preset Services] Dismiss Outcome');
