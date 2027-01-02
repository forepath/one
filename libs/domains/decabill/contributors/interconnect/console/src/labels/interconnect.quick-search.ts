import { moduleDetail } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { INTERCONNECT_NETWORKS_PAGE_ID } from '../constants/interconnect.constants';

/** Private networks in the quick search. */
export function interconnectQuickSearch(): ContributorQuickSearchKinds {
  return {
    'interconnect.network': {
      label: $localize`:@@interconnect-navNetworks:Networks`,
      icon: 'diagram-3',
      link: moduleDetail(INTERCONNECT_NETWORKS_PAGE_ID),
    },
  };
}
