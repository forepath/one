import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const costCentersNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'finance',
      position: 40,
      item: {
        routerLink: ['/administration/cost-centers'],
        activePaths: ['/administration/cost-centers'],
        icon: 'bi-diagram-3',
        title: $localize`:@@featureContainer-adminCostCentersTitle:Cost accounting`,
        label: $localize`:@@featureContainer-adminCostCenters:Cost centers`,
      },
    },
  ],
});
