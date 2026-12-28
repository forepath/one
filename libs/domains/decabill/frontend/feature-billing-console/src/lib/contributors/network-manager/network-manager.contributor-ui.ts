import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import { NETWORK_MANAGER_SETTING_LABELS } from './network-manager-settings-labels';
import { NetworkManagerTabComponent } from './network-manager-tab/network-manager-tab.component';
import { NETWORK_MANAGER_FEATURE_KEY, NETWORK_MANAGER_TAB_ID } from './network-manager.constants';
import {
  networkManagerNotificationPresenters,
  networkManagerNotificationSources,
} from './network-manager.notifications';
import {
  applyNetworkChange$,
  loadNetworkOverview$,
  loadNetworkOverviewOnEnter$,
  pollNetworkOverview$,
  reloadNetworkOverviewAfterChange$,
  runNetworkTooling$,
} from './state/network-manager.effects';
import { NetworkManagerFacade } from './state/network-manager.facade';
import { networkManagerReducer } from './state/network-manager.reducer';

/**
 * Console side of the Network Manager add-on: the service tab (firewall, interfaces, routes, forwarding and NAT), its
 * store and the labels of its settings. Nothing outside this folder knows about the Network Manager.
 */
export const networkManagerContributorUi: ContributorUiModule = {
  tabComponents: {
    [NETWORK_MANAGER_TAB_ID]: NetworkManagerTabComponent,
  },
  ngrx: {
    facades: [NetworkManagerFacade],
    states: [{ name: NETWORK_MANAGER_FEATURE_KEY, reducer: networkManagerReducer as ActionReducer<unknown> }],
    effects: {
      loadNetworkOverviewOnEnter$,
      loadNetworkOverview$,
      runNetworkTooling$,
      applyNetworkChange$,
      reloadNetworkOverviewAfterChange$,
      pollNetworkOverview$,
    },
  },
  tabLabels: networkManagerNotificationSources,
  settingLabels: NETWORK_MANAGER_SETTING_LABELS,
  notificationPresenters: networkManagerNotificationPresenters,
  notificationSources: networkManagerNotificationSources,
  routes: {
    customer: [],
    admin: [],
  },
  navItems: {
    customer: [],
    admin: [],
  },
};
