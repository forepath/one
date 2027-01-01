import type { ActionReducer } from '@ngrx/store';

import type { ContributorPage, ContributorUiModule } from '../contributor-ui.types';

import { NETWORK_MANAGER_SETTING_LABELS } from './network-manager-settings-labels';
import { NetworkManagerTabComponent } from './network-manager-tab/network-manager-tab.component';
import {
  NETWORK_ADMIN_ROUTE_DATA_KEY,
  NETWORK_FIREWALL_PRESETS_PAGE_ID,
  NETWORK_IPS_PRESETS_PAGE_ID,
  NETWORK_MANAGER_FEATURE_KEY,
  NETWORK_MANAGER_TAB_ID,
  NETWORK_PRESET_KIND_ROUTE_DATA_KEY,
} from './network-manager.constants';
import {
  networkManagerNoticePresenters,
  networkManagerNotificationPresenters,
  networkManagerNotificationSources,
} from './network-manager.notifications';
import { networkQuickSearchKinds } from './network-manager.quick-search';
import { NetworkPresetsPageComponent } from './network-presets-page/network-presets-page.component';
import type { NetworkPresetKind } from './network-presets.types';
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

/** The customer and the admin page of one kind of preset (the same component, told apart by route data). */
function presetPages(kind: NetworkPresetKind, label: string, title: string, adminTitle: string): ContributorPage[] {
  const data = { [NETWORK_PRESET_KIND_ROUTE_DATA_KEY]: kind };

  return [
    { area: 'customer', label, title, routes: [{ path: '', component: NetworkPresetsPageComponent, data }] },
    {
      area: 'admin',
      label,
      title: adminTitle,
      routes: [
        {
          path: '',
          component: NetworkPresetsPageComponent,
          data: { ...data, [NETWORK_ADMIN_ROUTE_DATA_KEY]: true },
        },
      ],
    },
  ];
}

/**
 * Console side of the Network Manager add-on: the service tab (firewall, IDS / IPS, interfaces, routes, forwarding and
 * NAT), the preset pages, its store, setting labels and notifications. Nothing outside this folder knows about the Network Manager.
 */
export const networkManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: networkQuickSearchKinds,
  tabComponents: {
    [NETWORK_MANAGER_TAB_ID]: NetworkManagerTabComponent,
  },
  pages: {
    [NETWORK_FIREWALL_PRESETS_PAGE_ID]: presetPages(
      'firewall',
      $localize`:@@featureNetworkManager-navFirewallPresets:Firewall presets`,
      $localize`:@@featureNetworkManager-navFirewallPresetsTitle:Firewall rules for several services`,
      $localize`:@@featureNetworkManager-navAdminFirewallPresetsTitle:Firewall presets of all customers`,
    ),
    [NETWORK_IPS_PRESETS_PAGE_ID]: presetPages(
      'ips',
      $localize`:@@featureNetworkManager-navIpsPresets:IDS / IPS presets`,
      $localize`:@@featureNetworkManager-navIpsPresetsTitle:IDS / IPS settings for several services`,
      $localize`:@@featureNetworkManager-navAdminIpsPresetsTitle:IDS / IPS presets of all customers`,
    ),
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
  noticePresenters: networkManagerNoticePresenters,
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
