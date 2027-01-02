import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { moduleDetail } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

/** Swarms in the quick search. */
export const containerManagerQuickSearch = (): ContributorQuickSearchKinds => ({
  'container-manager.swarm': {
    label: $localize`:@@container-manager-swarm-pageTitle:Swarms`,
    icon: 'boxes',
    link: moduleDetail(CONTAINER_SWARMS_PAGE_ID),
  },
});
