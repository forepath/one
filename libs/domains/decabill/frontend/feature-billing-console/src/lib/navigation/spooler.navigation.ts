import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const spoolerNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'documents',
      position: 50,
      item: {
        routerLink: ['/administration/spooler'],
        activePaths: ['/administration/spooler'],
        icon: 'bi-printer',
        title: $localize`:@@featureContainer-adminSpoolerTitle:Spooler: printouts and document sends`,
        label: $localize`:@@featureContainer-adminSpooler:Spooler`,
      },
    },
  ],
});
