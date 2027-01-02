import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const vehiclesQuickSearch: QuickSearchPart = {
  kinds: () => ({
    vehicles: {
      label: $localize`:@@featureVehiclesNav-overview:Vehicles`,
      icon: 'car-front',
      link: openInArea({ admin: ({ id }) => page('/administration/vehicles', id) }),
    },
  }),
  pageTexts: () => ({
    '/administration/vehicles': {
      keywords: $localize`:@@featureQuickSearch-kwVehicles:car, fleet, logbook, trip, fuel`,
    },
  }),
};
