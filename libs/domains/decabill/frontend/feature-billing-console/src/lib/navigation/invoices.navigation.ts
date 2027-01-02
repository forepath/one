import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const invoicesNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 50,
      item: {
        routerLink: ['/invoices'],
        activePaths: ['/invoices'],
        icon: 'bi-receipt',
        navKey: 'invoices',
        title: $localize`:@@featureContainer-invoicesTitle:Invoices`,
        label: $localize`:@@featureContainer-invoices:Billing`,
      },
    },
  ],
  admin: [
    {
      group: 'finance',
      position: 10,
      item: {
        routerLink: ['/administration/billing'],
        activePaths: ['/administration/billing'],
        icon: 'bi-receipt-cutoff',
        title: $localize`:@@featureContainer-adminBillingTitle:Billing`,
        label: $localize`:@@featureContainer-adminBilling:Billing`,
      },
    },
  ],
});
