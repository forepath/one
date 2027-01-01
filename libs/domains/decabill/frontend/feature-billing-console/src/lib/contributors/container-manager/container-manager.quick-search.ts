import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { moduleDetail } from '../module-quick-search-links';

import { CONTAINER_SWARMS_PAGE_ID } from './container-manager.constants';

/** Docker swarms in the quick search. */
export const containerQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'container-manager.swarm': {
    label: $localize`:@@featureContainerSwarm-pageTitle:Swarms`,
    icon: 'boxes',
    link: moduleDetail(CONTAINER_SWARMS_PAGE_ID),
  },
});
