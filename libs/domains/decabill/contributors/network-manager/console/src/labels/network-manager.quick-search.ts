import { modulePage } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { NETWORK_FIREWALL_PRESETS_PAGE_ID, NETWORK_IPS_PRESETS_PAGE_ID } from '../constants/network-manager.constants';

/** Firewall and IDS / IPS presets in the quick search. */
export function networkManagerQuickSearch(): ContributorQuickSearchKinds {
  return {
    'network-manager.firewall-preset': {
      label: $localize`:@@network-manager-navFirewallPresets:Firewall presets`,
      icon: 'bricks',
      link: modulePage(NETWORK_FIREWALL_PRESETS_PAGE_ID),
    },
    'network-manager.ips-preset': {
      label: $localize`:@@network-manager-navIpsPresets:IDS / IPS presets`,
      icon: 'shield-lock',
      link: modulePage(NETWORK_IPS_PRESETS_PAGE_ID),
    },
  };
}
