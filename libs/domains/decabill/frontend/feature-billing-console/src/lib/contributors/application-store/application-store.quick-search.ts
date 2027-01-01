import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { swarmTabLink } from '../container-manager/swarms/container-swarms.links';
import { moduleServiceTab } from '../module-quick-search-links';

import {
  APP_STORE_INSTALLATIONS_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from './application-store.constants';

/** Installed applications in the quick search. */
export const appStoreQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'application-store.installation': {
    label: $localize`:@@featureAppStore-navApplications:Applications`,
    icon: 'grid',
    link: (record) =>
      record.swarmId
        ? swarmTabLink(record.swarmId, APP_STORE_SWARM_TAB_ID, record.area === 'admin')
        : moduleServiceTab(APP_STORE_TAB_ID, APP_STORE_INSTALLATIONS_PAGE_ID)(record),
  },
});
