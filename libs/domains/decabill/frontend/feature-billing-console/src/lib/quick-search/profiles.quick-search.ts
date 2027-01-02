import type { QuickSearchPart } from './quick-search-part.types';

/** Extra words for the pages of the area `profiles`. Areas cannot bring theirs yet. */
export const profilesQuickSearch: QuickSearchPart = {
  pageTexts: () => ({
    '/administration/customer-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwCustomers:client, account, billing profile, address`,
    },
    '/administration/employee-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwEmployees:staff, team, HR, hourly rate`,
    },
    '/administration/supplier-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwSuppliers:vendor, creditor, purchase`,
    },
  }),
};
