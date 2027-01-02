import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const suppliersNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'operations',
      position: 20,
      item: {
        routerLink: ['/administration/supplier-profiles'],
        activePaths: ['/administration/supplier-profiles'],
        icon: 'bi-truck',
        title: $localize`:@@featureContainer-adminSupplierProfilesTitle:Supplier Profiles`,
        label: $localize`:@@featureContainer-adminSupplierProfiles:Suppliers`,
      },
    },
  ],
});
