import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { moduleDetail } from '../module-quick-search-links';

import { INTERCONNECT_NETWORKS_PAGE_ID } from './interconnect.constants';

/** Private networks in the quick search. */
export const interconnectQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'interconnect.network': {
    label: $localize`:@@featureInterconnect-navNetworks:Networks`,
    icon: 'diagram-3',
    link: moduleDetail(INTERCONNECT_NETWORKS_PAGE_ID),
  },
});
