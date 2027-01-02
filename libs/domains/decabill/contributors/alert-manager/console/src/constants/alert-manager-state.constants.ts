import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { AlertChartLinesService } from '../services/alert-chart-lines.service';
import { AlertManagerService } from '../services/alert-manager.service';
import * as alertManagerEffects from '../state/alert-manager/alert-manager.effects';
import { AlertManagerFacade } from '../state/alert-manager/alert-manager.facade';
import { alertManagerReducer } from '../state/alert-manager/alert-manager.reducer';

import { ALERT_MANAGER_KEY } from './alert-manager.constants';

/** Everything that the tab, the pages and the lines in charts need, loaded with the first of them. */
export const ALERT_MANAGER_STATE: ContributorState = [
  AlertManagerService,
  AlertChartLinesService,
  AlertManagerFacade,
  provideState(ALERT_MANAGER_KEY, alertManagerReducer),
  provideEffects(alertManagerEffects),
];
