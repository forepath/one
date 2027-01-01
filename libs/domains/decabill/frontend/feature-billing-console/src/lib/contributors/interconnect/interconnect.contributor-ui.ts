import type { ActionReducer } from '@ngrx/store';

import type { ContributorUiModule } from '../contributor-ui.types';

import { InterconnectNetworkDetailPageComponent } from './interconnect-network-detail-page/interconnect-network-detail-page.component';
import { InterconnectNetworksPageComponent } from './interconnect-networks-page/interconnect-networks-page.component';
import { INTERCONNECT_SETTING_LABELS } from './interconnect-settings-labels';
import { InterconnectTabComponent } from './interconnect-tab/interconnect-tab.component';
import {
  INTERCONNECT_ADMIN_ROUTE_DATA_KEY,
  INTERCONNECT_FEATURE_KEY,
  INTERCONNECT_NETWORKS_PAGE_ID,
  INTERCONNECT_TAB_ID,
} from './interconnect.constants';
import {
  interconnectNoticePresenters,
  interconnectNotificationPresenters,
  interconnectNotificationSources,
} from './interconnect.notifications';
import { interconnectQuickSearchKinds } from './interconnect.quick-search';
import {
  loadInterconnectNetwork$,
  loadInterconnectNetworkOnOpen$,
  loadInterconnectNetworks$,
  loadInterconnectNetworksOnEnter$,
  loadInterconnectSection$,
  loadInterconnectServiceOnEnter$,
  loadInterconnectServiceOverview$,
  pollInterconnectNetwork$,
  pollInterconnectService$,
  reloadInterconnectAfterMutation$,
  runInterconnectMutation$,
} from './state/interconnect.effects';
import { InterconnectFacade } from './state/interconnect.facade';
import { interconnectReducer } from './state/interconnect.reducer';

const customerLabel = $localize`:@@featureInterconnect-navNetworks:Networks`;
const customerTitle = $localize`:@@featureInterconnect-navNetworksTitle:Private networks between your services`;
const adminLabel = $localize`:@@featureInterconnect-navAdminNetworks:Networks`;
const adminTitle = $localize`:@@featureInterconnect-navAdminNetworksTitle:Private networks of all customers (Interconnect)`;

/**
 * Console side of the Interconnect add-on: the service tab, the customer and admin "Networks" pages (navigation entry
 * `networks` of the backend module), its store, setting labels and notifications. Nothing outside this folder knows
 * about Interconnect.
 */
export const interconnectContributorUi: ContributorUiModule = {
  quickSearchKinds: interconnectQuickSearchKinds,
  tabComponents: {
    [INTERCONNECT_TAB_ID]: InterconnectTabComponent,
  },
  pages: {
    // One entry id, two areas: the customer page and the admin page share the components (admin endpoints by data).
    [INTERCONNECT_NETWORKS_PAGE_ID]: [
      {
        area: 'customer',
        label: customerLabel,
        title: customerTitle,
        routes: [
          { path: '', component: InterconnectNetworksPageComponent },
          { path: ':networkId', component: InterconnectNetworkDetailPageComponent },
        ],
      },
      {
        area: 'admin',
        label: adminLabel,
        title: adminTitle,
        routes: [
          {
            path: '',
            component: InterconnectNetworksPageComponent,
            data: { [INTERCONNECT_ADMIN_ROUTE_DATA_KEY]: true },
          },
          {
            path: ':networkId',
            component: InterconnectNetworkDetailPageComponent,
            data: { [INTERCONNECT_ADMIN_ROUTE_DATA_KEY]: true },
          },
        ],
      },
    ],
  },
  ngrx: {
    facades: [InterconnectFacade],
    states: [{ name: INTERCONNECT_FEATURE_KEY, reducer: interconnectReducer as ActionReducer<unknown> }],
    effects: {
      loadInterconnectNetworksOnEnter$,
      loadInterconnectNetworks$,
      loadInterconnectNetworkOnOpen$,
      loadInterconnectNetwork$,
      loadInterconnectSection$,
      loadInterconnectServiceOnEnter$,
      loadInterconnectServiceOverview$,
      runInterconnectMutation$,
      reloadInterconnectAfterMutation$,
      pollInterconnectNetwork$,
      pollInterconnectService$,
    },
  },
  settingLabels: INTERCONNECT_SETTING_LABELS,
  notificationPresenters: interconnectNotificationPresenters,
  noticePresenters: interconnectNoticePresenters,
  notificationSources: interconnectNotificationSources,
};
