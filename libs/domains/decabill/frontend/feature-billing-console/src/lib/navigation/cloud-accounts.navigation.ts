import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const cloudAccountsNavigation = (): NavigationPart => ({
  account: [
    {
      position: 40,
      isCustomerPage: true,
      item: {
        routerLink: ['/cloud-accounts'],
        activePaths: ['/cloud-accounts'],
        icon: 'bi-cloud',
        navKey: 'cloud-accounts',
        title: $localize`:@@featureContainer-cloudAccountsTitle:Cloud accounts`,
        label: $localize`:@@featureContainer-cloudAccounts:Cloud accounts`,
      },
    },
  ],
});
