import { list, openInArea } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const catalogQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'service-plans': {
      label: $localize`:@@featureContainer-servicePlans:Plans`,
      icon: 'cart',
      link: openInArea({ admin: list('/administration/service-plans', 'q') }),
    },
    'service-types': {
      label: $localize`:@@featureContainer-serviceTypes:Providers`,
      icon: 'box',
      link: openInArea({ admin: list('/administration/service-types', 'q') }),
    },
    addons: {
      label: $localize`:@@featureContainer-addons:Add-ons`,
      icon: 'puzzle',
      link: openInArea({ admin: list('/administration/addons', 'q') }),
    },
    scripts: {
      label: $localize`:@@featureContainer-scripts:Scripts`,
      icon: 'sliders',
      link: openInArea({ admin: list('/administration/scripts', 'q') }),
    },
    meters: {
      label: $localize`:@@featureContainer-meters:Meters`,
      icon: 'speedometer2',
      link: openInArea({ admin: list('/administration/meters', 'q') }),
    },
  }),
  pageTexts: () => ({
    '/administration/service-plans': {
      keywords: $localize`:@@featureQuickSearch-kwPlans:product, price, tariff, package`,
    },
    '/administration/service-types': {
      keywords: $localize`:@@featureQuickSearch-kwProviders:cloud, Hetzner, credentials, server type, registrar`,
    },
    '/administration/scripts': { keywords: $localize`:@@featureQuickSearch-kwScripts:cloud-init, setup, automation` },
    '/administration/addons': { keywords: $localize`:@@featureQuickSearch-kwAddons:module, extension, option` },
    '/administration/meters': { keywords: $localize`:@@featureQuickSearch-kwMeters:usage, traffic, consumption` },
  }),
};
