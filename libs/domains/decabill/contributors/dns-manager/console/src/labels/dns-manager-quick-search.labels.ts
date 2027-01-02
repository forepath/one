import { moduleDetail, moduleServiceTab } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { DNS_DOMAINS_PAGE_ID, DNS_MANAGER_TAB_ID, DNS_ZONES_PAGE } from '../constants/dns-manager.constants';

/** DNS zones and subdomains in the quick search. */
export const dnsQuickSearchKinds = (): ContributorQuickSearchKinds => ({
  'dns-manager.zone': {
    label: $localize`:@@dns-manager-zone-title:DNS zones`,
    icon: 'globe2',
    link: (record) =>
      record.area === 'admin'
        ? { commands: [...DNS_ZONES_PAGE, record.id] }
        : moduleDetail(DNS_DOMAINS_PAGE_ID)(record),
  },
  'dns-manager.subdomain': {
    label: $localize`:@@dns-manager-tabSubdomains:Subdomains`,
    icon: 'globe2',
    link: moduleServiceTab(DNS_MANAGER_TAB_ID, DNS_DOMAINS_PAGE_ID),
  },
});
