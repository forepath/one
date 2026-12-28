import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import { CONTAINER_MANAGER_SETTING_LABELS } from './container-manager-settings-labels';
import { ContainerManagerTabComponent } from './container-manager-tab/container-manager-tab.component';
import { CONTAINER_MANAGER_FEATURE_KEY, CONTAINER_MANAGER_TAB_ID } from './container-manager.constants';
import {
  installContainerManagerDocker$,
  loadComposeFilesOnOpen$,
  loadContainerDetailsOnSelect$,
  loadContainerManagerLogs$,
  loadContainerManagerResources$,
  loadContainerManagerStatsHistory$,
  loadResourcesOnEnter$,
  pollContainerManagerLogs$,
  pollContainerManagerStatsHistory$,
  pollWhileDockerInstalls$,
  reloadResourcesAfterAction$,
  reloadStatsHistoryOnRange$,
  removeContainerManagerResource$,
  runComposeAction$,
  runContainerManagerContainerAction$,
} from './state/container-manager.effects';
import { ContainerManagerFacade } from './state/container-manager.facade';
import { containerManagerReducer } from './state/container-manager.reducer';

/**
 * Console side of the Container Manager add-on: the service tab with every Docker resource of the host, its store and
 * the labels of its settings. Nothing outside this folder knows about the Container Manager.
 */
export const containerManagerContributorUi: ContributorUiModule = {
  tabComponents: {
    [CONTAINER_MANAGER_TAB_ID]: ContainerManagerTabComponent,
  },
  ngrx: {
    facades: [ContainerManagerFacade],
    states: [{ name: CONTAINER_MANAGER_FEATURE_KEY, reducer: containerManagerReducer as ActionReducer<unknown> }],
    effects: {
      loadResourcesOnEnter$,
      loadContainerManagerResources$,
      loadContainerDetailsOnSelect$,
      reloadStatsHistoryOnRange$,
      loadContainerManagerStatsHistory$,
      loadContainerManagerLogs$,
      pollContainerManagerLogs$,
      pollContainerManagerStatsHistory$,
      runContainerManagerContainerAction$,
      removeContainerManagerResource$,
      reloadResourcesAfterAction$,
      loadComposeFilesOnOpen$,
      runComposeAction$,
      installContainerManagerDocker$,
      pollWhileDockerInstalls$,
    },
  },
  tabLabels: () => ({
    [CONTAINER_MANAGER_TAB_ID]: $localize`:@@decabillNotifications-sourceContainerManager:Containers`,
  }),
  settingLabels: CONTAINER_MANAGER_SETTING_LABELS,
  // Display name of the module's live notifications (`addon.notice`, `addon.action_performed`).
  notificationSources: () => ({
    'container-manager': $localize`:@@decabillNotifications-sourceContainerManager:Containers`,
  }),
  routes: {
    customer: [],
    admin: [],
  },
  navItems: {
    customer: [],
    admin: [],
  },
};
