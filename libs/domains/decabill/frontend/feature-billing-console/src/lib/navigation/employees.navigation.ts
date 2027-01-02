import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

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
