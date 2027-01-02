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

export const employeesNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'hr',
      position: 10,
      isVisible: (viewer) => viewer.isFullAdmin,
      item: {
        routerLink: ['/administration/employee-profiles'],
        activePaths: ['/administration/employee-profiles'],
        icon: 'bi-person-vcard',
        title: $localize`:@@featureContainer-adminEmployeeProfilesTitle:Employee profiles`,
        label: $localize`:@@featureContainer-adminEmployeeProfiles:Employees`,
      },
    },
  ],
});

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
