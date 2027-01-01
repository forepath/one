import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import { CONTAINER_MANAGER_SETTING_LABELS } from './container-manager-settings-labels';
import { ContainerManagerTabComponent } from './container-manager-tab/container-manager-tab.component';
import {
  CONTAINER_MANAGER_FEATURE_KEY,
  CONTAINER_MANAGER_TAB_ID,
  CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY,
  CONTAINER_SWARMS_PAGE_ID,
} from './container-manager.constants';
import { containerManagerNoticePresenters } from './container-manager.notifications';
import { containerQuickSearchKinds } from './container-manager.quick-search';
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
import { SwarmDetailPageComponent } from './swarms/swarm-detail-page/swarm-detail-page.component';
import { SwarmsPageComponent } from './swarms/swarms-page/swarms-page.component';

const swarmsLabel = $localize`:@@featureContainerSwarm-pageTitle:Swarms`;
const swarmsData = { [CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY]: true };

/**
 * Console side of the Container Manager add-on: the service tab with every Docker resource of the host, its store,
 * the labels of its settings and the customer and admin "Swarms" pages (navigation entry `swarms` of the backend module). Nothing outside this folder knows about the Container Manager.
 */
export const containerManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: containerQuickSearchKinds,
  tabComponents: {
    [CONTAINER_MANAGER_TAB_ID]: ContainerManagerTabComponent,
  },
  pages: {
    [CONTAINER_SWARMS_PAGE_ID]: [
      {
        area: 'customer',
        label: swarmsLabel,
        title: $localize`:@@featureContainerSwarm-navTitle:Docker swarms across your servers`,
        routes: [
          { path: '', component: SwarmsPageComponent },
          { path: ':swarmId', component: SwarmDetailPageComponent },
        ],
      },
      {
        area: 'admin',
        label: swarmsLabel,
        title: $localize`:@@featureContainerSwarm-navAdminTitle:Docker swarms of all customers (Containers)`,
        routes: [
          { path: '', component: SwarmsPageComponent, data: swarmsData },
          { path: ':swarmId', component: SwarmDetailPageComponent, data: swarmsData },
        ],
      },
    ],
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
  noticePresenters: containerManagerNoticePresenters,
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
