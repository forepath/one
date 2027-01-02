import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const offersNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 40,
      item: {
        routerLink: ['/offers'],
        activePaths: ['/offers'],
        icon: 'bi-file-earmark-text',
        navKey: 'offers',
        title: $localize`:@@featureContainer-offersTitle:Offers`,
        label: $localize`:@@featureContainer-offers:Offers`,
      },
    },
  ],
  admin: [
    {
      group: 'sales',
      position: 50,
      item: {
        routerLink: ['/administration/offers'],
        activePaths: ['/administration/offers'],
        icon: 'bi-file-earmark-text',
        title: $localize`:@@featureContainer-adminOffersTitle:Offers`,
        label: $localize`:@@featureContainer-adminOffers:Offers`,
      },
    },
  ],
});
