import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorPageRoute } from '@forepath/shared/frontend/util-contributor-ui';

import {
  INTERCONNECT_ADMIN_ROUTE_DATA_KEY,
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_NETWORKS_PAGE_ID,
  INTERCONNECT_TAB_ID,
} from './constants/interconnect.constants';
import { INTERCONNECT_SETTING_LABELS } from './labels/interconnect-settings.labels';
import { interconnectNotices } from './labels/interconnect.notices';
import { interconnectQuickSearch } from './labels/interconnect.quick-search';

/** List and detail page of the networks for both areas, told apart by route data. */
const loadNetworkPages =
  (data?: Record<string, unknown>): ContributorPageRoute['load'] =>
  async () => {
    const [{ InterconnectNetworksPageComponent }, { InterconnectNetworkDetailPageComponent }] = await Promise.all([
      import('./pages/interconnect-networks-page/interconnect-networks-page.component'),
      import('./pages/interconnect-network-detail-page/interconnect-network-detail-page.component'),
    ]);

    return [
      { path: '', component: InterconnectNetworksPageComponent, ...(data ? { data } : {}) },
      { path: ':networkId', component: InterconnectNetworkDetailPageComponent, ...(data ? { data } : {}) },
    ];
  };

/** Interconnect: private networks between servers, in a service tab and on pages of their own. */
export default defineDecabillContributorUi({
  key: INTERCONNECT_MODULE_KEY,
  displayName: () => $localize`:@@interconnect-name:Interconnect`,
  state: () => import('./constants/interconnect-state.constants').then(({ INTERCONNECT_STATE }) => INTERCONNECT_STATE),
  labels: { settings: INTERCONNECT_SETTING_LABELS },
  notices: interconnectNotices,
  quickSearch: interconnectQuickSearch,
  routes: [
    {
      id: INTERCONNECT_NETWORKS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@interconnect-navNetworks:Networks`,
      title: () => $localize`:@@interconnect-navNetworksTitle:Private networks between your services`,
      load: loadNetworkPages(),
    },
    {
      id: INTERCONNECT_NETWORKS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@interconnect-navAdminNetworks:Networks`,
      title: () => $localize`:@@interconnect-navAdminNetworksTitle:Private networks of all customers (Interconnect)`,
      load: loadNetworkPages({ [INTERCONNECT_ADMIN_ROUTE_DATA_KEY]: true }),
    },
  ],
  contributes: [
    serviceTabUi({
      id: INTERCONNECT_TAB_ID,
      load: () =>
        import('./components/interconnect-tab/interconnect-tab.component').then(
          ({ InterconnectTabComponent }) => InterconnectTabComponent,
        ),
    }),
  ],
});
