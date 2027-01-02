import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const overviewNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 10,
      item: {
        routerLink: ['/dashboard'],
        activePaths: ['/dashboard'],
        icon: 'bi-speedometer2',
        navKey: 'dashboard',
        title: $localize`:@@featureContainer-overviewTitle:Dashboard`,
        label: $localize`:@@featureContainer-overview:Dashboard`,
      },
    },
  ],
  admin: [
    {
      group: 'overview',
      position: 10,
      item: {
        routerLink: ['/administration/overview'],
        activePaths: ['/administration/overview'],
        icon: 'bi-speedometer2',
        title: $localize`:@@featureContainer-adminOverviewTitle:Dashboard`,
        label: $localize`:@@featureContainer-adminOverview:Dashboard`,
      },
    },
  ],
});
