import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { InterconnectService } from '../services/interconnect.service';
import * as interconnectEffects from '../state/interconnect/interconnect.effects';
import { InterconnectFacade } from '../state/interconnect/interconnect.facade';
import { interconnectReducer } from '../state/interconnect/interconnect.reducer';
import * as interconnectLookupsEffects from '../state/interconnect-lookups/interconnect-lookups.effects';
import { InterconnectLookupsFacade } from '../state/interconnect-lookups/interconnect-lookups.facade';
import { interconnectLookupsReducer } from '../state/interconnect-lookups/interconnect-lookups.reducer';

import { INTERCONNECT_LOOKUPS_FEATURE_KEY } from './interconnect-lookups.constants';
import { INTERCONNECT_FEATURE_KEY } from './interconnect.constants';

/** Everything that the tab and the pages of the networks need, loaded with them. */
export const INTERCONNECT_STATE: ContributorState = [
  InterconnectService,
  InterconnectFacade,
  InterconnectLookupsFacade,
  provideState(INTERCONNECT_FEATURE_KEY, interconnectReducer),
  provideState(INTERCONNECT_LOOKUPS_FEATURE_KEY, interconnectLookupsReducer),
  provideEffects(interconnectEffects, interconnectLookupsEffects),
];
