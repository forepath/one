import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { AntivirusService } from '../services/antivirus.service';
import * as antivirusEffects from '../state/antivirus/antivirus.effects';
import { AntivirusFacade } from '../state/antivirus/antivirus.facade';
import { antivirusReducer } from '../state/antivirus/antivirus.reducer';

import { ANTIVIRUS_FEATURE_KEY } from './antivirus.constants';

/** Everything that the tab needs, loaded with it. */
export const ANTIVIRUS_STATE: ContributorState = [
  AntivirusService,
  AntivirusFacade,
  provideState(ANTIVIRUS_FEATURE_KEY, antivirusReducer),
  provideEffects(antivirusEffects),
];
