import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const dunningNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'finance',
      position: 20,
      item: {
        routerLink: ['/administration/dunning'],
        activePaths: ['/administration/dunning'],
        icon: 'bi-envelope-exclamation',
        title: $localize`:@@featureContainer-adminDunningTitle:Dunning: reminders and collection`,
        label: $localize`:@@featureContainer-adminDunning:Dunning`,
      },
    },
  ],
});
