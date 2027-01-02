import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { UpdateManagerService } from '../services/update-manager.service';
import * as updateManagerEffects from '../state/update-manager/update-manager.effects';
import { UpdateManagerFacade } from '../state/update-manager/update-manager.facade';
import { updateManagerReducer } from '../state/update-manager/update-manager.reducer';

import { UPDATE_MANAGER_FEATURE_KEY } from './update-manager.constants';

/** Everything that the tab needs, loaded with it. */
export const UPDATE_MANAGER_STATE: ContributorState = [
  UpdateManagerService,
  UpdateManagerFacade,
  provideState(UPDATE_MANAGER_FEATURE_KEY, updateManagerReducer),
  provideEffects(updateManagerEffects),
];
