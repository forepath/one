import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const catalogNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'catalog',
      position: 10,
      item: {
        routerLink: ['/administration/service-plans'],
        activePaths: ['/administration/service-plans'],
        icon: 'bi-cart',
        title: $localize`:@@featureContainer-servicePlansTitle:Plans`,
        label: $localize`:@@featureContainer-servicePlans:Plans`,
      },
    },
    {
      group: 'catalog',
      position: 20,
      item: {
        routerLink: ['/administration/service-types'],
        activePaths: ['/administration/service-types', '/administration/dns-zones'],
        icon: 'bi-box',
        title: $localize`:@@featureContainer-serviceTypesTitle:Providers`,
        label: $localize`:@@featureContainer-serviceTypes:Providers`,
      },
    },
    {
      group: 'catalog',
      position: 30,
      item: {
        routerLink: ['/administration/scripts'],
        activePaths: ['/administration/scripts'],
        icon: 'bi-sliders',
        title: $localize`:@@featureContainer-scriptsTitle:Scripts`,
        label: $localize`:@@featureContainer-scripts:Scripts`,
      },
    },
    {
      group: 'catalog',
      position: 40,
      item: {
        routerLink: ['/administration/addons'],
        activePaths: ['/administration/addons'],
        icon: 'bi-puzzle',
        title: $localize`:@@featureContainer-addonsTitle:Add-ons`,
        label: $localize`:@@featureContainer-addons:Add-ons`,
      },
    },
    {
      group: 'catalog',
      position: 50,
      item: {
        routerLink: ['/administration/meters'],
        activePaths: ['/administration/meters'],
        icon: 'bi-speedometer2',
        title: $localize`:@@featureContainer-metersTitle:Meters`,
        label: $localize`:@@featureContainer-meters:Meters`,
      },
    },
  ],
});
