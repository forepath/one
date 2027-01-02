import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorPageRoute } from '@forepath/shared/frontend/util-contributor-ui';

import {
  NETWORK_ADMIN_ROUTE_DATA_KEY,
  NETWORK_FIREWALL_PRESETS_PAGE_ID,
  NETWORK_IPS_PRESETS_PAGE_ID,
  NETWORK_MANAGER_KEY,
  NETWORK_MANAGER_TAB_ID,
  NETWORK_PRESET_KIND_ROUTE_DATA_KEY,
} from './constants/network-manager.constants';
import { NETWORK_MANAGER_SETTING_LABELS } from './labels/network-manager-settings.labels';
import { networkManagerNotices } from './labels/network-manager.notices';
import { networkManagerQuickSearch } from './labels/network-manager.quick-search';
import type { NetworkPresetKind } from './types/network-presets.types';

/** The same page for both areas, told apart by route data. */
function presetPage(
  kind: NetworkPresetKind,
  page: Pick<ContributorPageRoute, 'id' | 'area' | 'label' | 'title'>,
): ContributorPageRoute {
  const data = {
    [NETWORK_PRESET_KIND_ROUTE_DATA_KEY]: kind,
    ...(page.area === 'admin' ? { [NETWORK_ADMIN_ROUTE_DATA_KEY]: true } : {}),
  };

  return {
    ...page,
    load: () =>
      import('./pages/network-presets-page/network-presets-page.component').then(({ NetworkPresetsPageComponent }) => [
        { path: '', component: NetworkPresetsPageComponent, data },
      ]),
  };
}

const firewallPresetsLabel = (): string => $localize`:@@network-manager-navFirewallPresets:Firewall presets`;
const ipsPresetsLabel = (): string => $localize`:@@network-manager-navIpsPresets:IDS / IPS presets`;

/** Network of a server: firewall, IDS / IPS, interfaces, routes and NAT in a service tab, and pages for the presets. */
export default defineDecabillContributorUi({
  key: NETWORK_MANAGER_KEY,
  displayName: () => $localize`:@@network-manager-name:Network`,
  state: () =>
    import('./constants/network-manager-state.constants').then(({ NETWORK_MANAGER_STATE }) => NETWORK_MANAGER_STATE),
  labels: { settings: NETWORK_MANAGER_SETTING_LABELS },
  notices: networkManagerNotices,
  quickSearch: networkManagerQuickSearch,
  routes: [
    presetPage('firewall', {
      id: NETWORK_FIREWALL_PRESETS_PAGE_ID,
      area: 'customer',
      label: firewallPresetsLabel,
      title: () => $localize`:@@network-manager-navFirewallPresetsTitle:Firewall rules for several services`,
    }),
    presetPage('firewall', {
      id: NETWORK_FIREWALL_PRESETS_PAGE_ID,
      area: 'admin',
      label: firewallPresetsLabel,
      title: () => $localize`:@@network-manager-navAdminFirewallPresetsTitle:Firewall presets of all customers`,
    }),
    presetPage('ips', {
      id: NETWORK_IPS_PRESETS_PAGE_ID,
      area: 'customer',
      label: ipsPresetsLabel,
      title: () => $localize`:@@network-manager-navIpsPresetsTitle:IDS / IPS settings for several services`,
    }),
    presetPage('ips', {
      id: NETWORK_IPS_PRESETS_PAGE_ID,
      area: 'admin',
      label: ipsPresetsLabel,
      title: () => $localize`:@@network-manager-navAdminIpsPresetsTitle:IDS / IPS presets of all customers`,
    }),
  ],
  contributes: [
    serviceTabUi({
      id: NETWORK_MANAGER_TAB_ID,
      label: () => $localize`:@@network-manager-name:Network`,
      load: () =>
        import('./components/network-manager-tab/network-manager-tab.component').then(
          (component) => component.NetworkManagerTabComponent,
        ),
    }),
  ],
});
