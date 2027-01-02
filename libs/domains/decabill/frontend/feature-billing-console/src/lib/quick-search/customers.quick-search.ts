import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const customersQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'customer-profiles': {
      label: $localize`:@@featureContainer-adminProfiles:Customers`,
      icon: 'person-badge',
      link: openInArea({ admin: ({ id }) => page('/administration/customer-profiles', id) }),
    },
  }),
  pageTexts: () => ({
    '/administration/customer-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwCustomers:client, account, billing profile, address`,
    },
  }),
};
