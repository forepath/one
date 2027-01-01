import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { moduleDetail } from '../module-quick-search-links';

import { DOMAINS_PAGE_ID } from './domain-manager.constants';

/** Registered domains in the quick search. */
export const domainQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'domain-manager.domain': {
    label: $localize`:@@featureDomains-title:Domains`,
    icon: 'globe',
    link: moduleDetail(DOMAINS_PAGE_ID),
  },
});
