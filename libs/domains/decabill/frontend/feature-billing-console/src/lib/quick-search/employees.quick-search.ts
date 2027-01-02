import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const employeesQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'employee-profiles': {
      label: $localize`:@@featureContainer-adminEmployeeProfiles:Employees`,
      icon: 'person-vcard',
      link: openInArea({ admin: ({ id }) => page('/administration/employee-profiles', id) }),
    },
  }),
  pageTexts: () => ({
    '/administration/employee-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwEmployees:staff, team, HR, hourly rate`,
    },
  }),
};
