import { moduleDetail } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { DOMAINS_PAGE_ID } from '../constants/domain-manager.constants';

/** Registered domains in the quick search. */
export const domainQuickSearchKinds = (): ContributorQuickSearchKinds => ({
  'domain-manager.domain': {
    label: $localize`:@@domain-manager-title:Domains`,
    icon: 'globe',
    link: moduleDetail(DOMAINS_PAGE_ID),
  },
});
