import { moduleServiceTab } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import {
  APP_STORE_INSTALLATIONS_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from '../constants/application-store.constants';
import { swarmTabLink } from '../utils/app-store-links.utils';

/** Installed applications in the quick search. */
export const applicationStoreQuickSearch = (): ContributorQuickSearchKinds => ({
  'application-store.installation': {
    label: $localize`:@@application-store-navApplications:Applications`,
    icon: 'grid',
    link: (record) =>
      record.swarmId
        ? swarmTabLink(record.swarmId, APP_STORE_SWARM_TAB_ID, record.area === 'admin')
        : moduleServiceTab(APP_STORE_TAB_ID, APP_STORE_INSTALLATIONS_PAGE_ID)(record),
  },
});
