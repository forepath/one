import { openInArea, type OpenRecord, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

/** Accounts are managed on the profile of their customer. */
const openAccountsOfCustomer: OpenRecord = ({ parentId, type }) =>
  page('/administration/customer-profiles', ...(parentId ? [parentId, type] : []));

export const providerAccountsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'cloud-accounts': {
      label: $localize`:@@featureCloudAccounts-title:Cloud accounts`,
      icon: 'cloud',
      link: openInArea({ customer: ({ id }) => page('/cloud-accounts', id), admin: openAccountsOfCustomer }),
    },
    'dns-accounts': {
      label: $localize`:@@featureDnsAccounts-title:DNS accounts`,
      icon: 'globe2',
      link: openInArea({ customer: ({ id }) => page('/cloud-accounts/dns', id), admin: openAccountsOfCustomer }),
    },
  }),
  pageTexts: () => ({
    '/cloud-accounts': {
      keywords: $localize`:@@featureQuickSearch-kwCloudAccounts:own provider, credentials, API token, bring your own cloud`,
    },
  }),
};
