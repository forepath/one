import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { NetworkIpsService } from '../services/network-ips.service';
import { NetworkManagerService } from '../services/network-manager.service';
import { NetworkPresetsService } from '../services/network-presets.service';
import { NetworkServicePresetsService } from '../services/network-service-presets.service';
import * as networkIpsEffects from '../state/network-ips/network-ips.effects';
import { NetworkIpsFacade } from '../state/network-ips/network-ips.facade';
import { networkIpsReducer } from '../state/network-ips/network-ips.reducer';
import * as networkManagerEffects from '../state/network-manager/network-manager.effects';
import { NetworkManagerFacade } from '../state/network-manager/network-manager.facade';
import { networkManagerReducer } from '../state/network-manager/network-manager.reducer';
import * as networkPresetServicesEffects from '../state/network-preset-services/network-preset-services.effects';
import { NetworkPresetServicesFacade } from '../state/network-preset-services/network-preset-services.facade';
import { networkPresetServicesReducer } from '../state/network-preset-services/network-preset-services.reducer';
import * as networkPresetsEffects from '../state/network-presets/network-presets.effects';
import { NetworkPresetsFacade } from '../state/network-presets/network-presets.facade';
import { networkPresetsReducer } from '../state/network-presets/network-presets.reducer';
import * as networkServicePresetsEffects from '../state/network-service-presets/network-service-presets.effects';
import { NetworkServicePresetsFacade } from '../state/network-service-presets/network-service-presets.facade';
import { networkServicePresetsReducer } from '../state/network-service-presets/network-service-presets.reducer';

import {
  NETWORK_IPS_FEATURE_KEY,
  NETWORK_MANAGER_FEATURE_KEY,
  NETWORK_PRESET_SERVICES_FEATURE_KEY,
  NETWORK_PRESETS_FEATURE_KEY,
  NETWORK_SERVICE_PRESETS_FEATURE_KEY,
} from './network-manager.constants';

/** Everything that the tab and the pages of the presets need, loaded with them. */
export const NETWORK_MANAGER_STATE: ContributorState = [
  NetworkIpsService,
  NetworkManagerService,
  NetworkPresetsService,
  NetworkServicePresetsService,
  NetworkIpsFacade,
  NetworkManagerFacade,
  NetworkPresetServicesFacade,
  NetworkPresetsFacade,
  NetworkServicePresetsFacade,
  provideState(NETWORK_MANAGER_FEATURE_KEY, networkManagerReducer),
  provideState(NETWORK_IPS_FEATURE_KEY, networkIpsReducer),
  provideState(NETWORK_SERVICE_PRESETS_FEATURE_KEY, networkServicePresetsReducer),
  provideState(NETWORK_PRESETS_FEATURE_KEY, networkPresetsReducer),
  provideState(NETWORK_PRESET_SERVICES_FEATURE_KEY, networkPresetServicesReducer),
  provideEffects(
    networkManagerEffects,
    networkIpsEffects,
    networkServicePresetsEffects,
    networkPresetsEffects,
    networkPresetServicesEffects,
  ),
];
