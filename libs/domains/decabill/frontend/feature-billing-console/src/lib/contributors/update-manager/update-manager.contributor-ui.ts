import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import {
  loadUpdateManagerHistoryOnSelect$,
  loadUpdateManagerOnEnter$,
  loadUpdateManagerRunDetailOnSelect$,
  loadUpdateManagerHistory$,
  loadUpdateManagerOverview$,
  loadUpdateManagerRunDetail$,
  loadUpdateManagerRuns$,
  pollUpdateManagerActiveRun$,
  pollUpdateManagerRun$,
  rebootUpdateManagerHost$,
  reloadUpdateManagerAfterRunFinished$,
  retryUpdateManagerPollAfterFailure$,
  startUpdateManagerTask$,
} from './state/update-manager.effects';
import { UpdateManagerFacade } from './state/update-manager.facade';
import { updateManagerReducer } from './state/update-manager.reducer';
import { UPDATE_MANAGER_SETTING_LABELS } from './update-manager-settings-labels';
import { UpdateManagerTabComponent } from './update-manager-tab/update-manager-tab.component';
import { UPDATE_MANAGER_FEATURE_KEY, UPDATE_MANAGER_TAB_ID } from './update-manager.constants';
import {
  updateManagerNoticePresenters,
  updateManagerNotificationPresenters,
  updateManagerNotificationSources,
} from './update-manager.notifications';

/**
 * Console side of the Update Manager add-on: the service tab with the package managers, pending updates and update
 * tasks of the host, its store and the labels of its settings. Nothing outside this folder knows about it.
 */
export const updateManagerContributorUi: ContributorUiModule = {
  tabComponents: {
    [UPDATE_MANAGER_TAB_ID]: UpdateManagerTabComponent,
  },
  ngrx: {
    facades: [UpdateManagerFacade],
    states: [{ name: UPDATE_MANAGER_FEATURE_KEY, reducer: updateManagerReducer as ActionReducer<unknown> }],
    effects: {
      loadUpdateManagerOnEnter$,
      loadUpdateManagerOverview$,
      loadUpdateManagerRuns$,
      loadUpdateManagerHistoryOnSelect$,
      loadUpdateManagerHistory$,
      loadUpdateManagerRunDetailOnSelect$,
      loadUpdateManagerRunDetail$,
      pollUpdateManagerActiveRun$,
      pollUpdateManagerRun$,
      retryUpdateManagerPollAfterFailure$,
      reloadUpdateManagerAfterRunFinished$,
      startUpdateManagerTask$,
      rebootUpdateManagerHost$,
    },
  },
  tabLabels: updateManagerNotificationSources,
  settingLabels: UPDATE_MANAGER_SETTING_LABELS,
  notificationPresenters: updateManagerNotificationPresenters,
  noticePresenters: updateManagerNoticePresenters,
  notificationSources: updateManagerNotificationSources,
  routes: {
    customer: [],
    admin: [],
  },
  navItems: {
    customer: [],
    admin: [],
  },
};
