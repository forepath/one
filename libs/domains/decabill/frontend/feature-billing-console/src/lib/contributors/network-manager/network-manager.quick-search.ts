import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { modulePage } from '../module-quick-search-links';

import { NETWORK_FIREWALL_PRESETS_PAGE_ID, NETWORK_IPS_PRESETS_PAGE_ID } from './network-manager.constants';

/** Firewall and IDS / IPS presets in the quick search. */
export const networkQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'network-manager.firewall-preset': {
    label: $localize`:@@featureNetworkManager-navFirewallPresets:Firewall presets`,
    icon: 'bricks',
    link: modulePage(NETWORK_FIREWALL_PRESETS_PAGE_ID),
  },
  'network-manager.ips-preset': {
    label: $localize`:@@featureNetworkManager-navIpsPresets:IDS / IPS presets`,
    icon: 'shield-lock',
    link: modulePage(NETWORK_IPS_PRESETS_PAGE_ID),
  },
});
