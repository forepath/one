import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const customersNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'sales',
      position: 10,
      item: {
        routerLink: ['/administration/customer-profiles'],
        activePaths: ['/administration/customer-profiles'],
        icon: 'bi-person-badge',
        title: $localize`:@@featureContainer-adminProfilesTitle:Billing Profiles`,
        label: $localize`:@@featureContainer-adminProfiles:Customers`,
      },
    },
  ],
});
