import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { moduleDetail, moduleServiceTab } from '../module-quick-search-links';

import { DNS_DOMAINS_PAGE_ID, DNS_MANAGER_TAB_ID } from './dns-manager.constants';

/** DNS zones and subdomains in the quick search. */
export const dnsQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'dns-manager.zone': {
    label: $localize`:@@featureDnsZones-title:DNS zones`,
    icon: 'globe2',
    link: (record) =>
      record.area === 'admin'
        ? { commands: ['/administration/dns-zones', record.id] }
        : moduleDetail(DNS_DOMAINS_PAGE_ID)(record),
  },
  'dns-manager.subdomain': {
    label: $localize`:@@featureDnsManager-tabSubdomains:Subdomains`,
    icon: 'globe2',
    link: moduleServiceTab(DNS_MANAGER_TAB_ID, DNS_DOMAINS_PAGE_ID),
  },
});
