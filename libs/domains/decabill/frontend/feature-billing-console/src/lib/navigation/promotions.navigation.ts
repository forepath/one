import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const promotionsNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 30,
      item: {
        routerLink: ['/promotions'],
        activePaths: ['/promotions'],
        icon: 'bi-tag',
        navKey: 'promotions',
        title: $localize`:@@featureContainer-promotionsTitle:Promotions`,
        label: $localize`:@@featureContainer-promotions:Promotions`,
      },
    },
  ],
  admin: [
    {
      group: 'sales',
      position: 60,
      item: {
        routerLink: ['/administration/promotions'],
        activePaths: ['/administration/promotions'],
        icon: 'bi-tag',
        title: $localize`:@@featureContainer-adminPromotionsTitle:Promotions`,
        label: $localize`:@@featureContainer-adminPromotions:Promotions`,
      },
    },
  ],
});
