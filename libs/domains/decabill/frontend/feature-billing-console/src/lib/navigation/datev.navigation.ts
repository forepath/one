import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const datevNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'finance',
      position: 60,
      isVisible: (viewer) => viewer.isDatevExportEnabled,
      item: {
        routerLink: ['/administration/datev-exports'],
        activePaths: ['/administration/datev-exports'],
        icon: 'bi-file-earmark-spreadsheet',
        title: $localize`:@@featureContainer-adminDatevExportsTitle:DATEV Exports`,
        label: $localize`:@@featureContainer-adminDatevExports:DATEV`,
      },
    },
  ],
});
