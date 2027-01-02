import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const accountingNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'finance',
      position: 30,
      isVisible: (viewer) => viewer.isAccountingEnabled,
      item: {
        routerLink: ['/administration/accounting'],
        activePaths: ['/administration/accounting'],
        icon: 'bi-journal-bookmark',
        title: $localize`:@@featureContainer-adminAccountingTitle:Accounting`,
        label: $localize`:@@featureContainer-adminAccounting:Accounting`,
      },
    },
  ],
});
