import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const vehiclesNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'operations',
      position: 50,
      item: {
        routerLink: ['/administration/vehicles'],
        activePaths: ['/administration/vehicles'],
        icon: 'bi-truck',
        title: $localize`:@@featureVehiclesNavEntry-title:Fleet: vehicles, logbook, fuel, maintenance and accidents`,
        label: $localize`:@@featureVehiclesNavEntry-label:Vehicles`,
      },
    },
  ],
});
