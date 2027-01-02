import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const outputNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'documents',
      position: 50,
      item: {
        routerLink: ['/administration/spooler'],
        activePaths: ['/administration/spooler'],
        icon: 'bi-printer',
        title: $localize`:@@output-navigationTitle:Spooler: printouts and document sends`,
        label: $localize`:@@output-navigation:Spooler`,
      },
    },
  ],
});
