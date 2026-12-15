import { DNS_MANAGER_TAB_ID } from '@forepath/decabill/frontend/data-access-billing-console';

import { DnsManagerTabComponent } from '../service-detail-page/tabs/dns-manager-tab/dns-manager-tab.component';

import type { ContributorUiModule } from './contributor-ui.types';

/** DNS Manager add-on: "DNS" service tab (signals + data-access services, no store state). */
export const dnsManagerContributorUi: ContributorUiModule = {
  tabComponents: {
    [DNS_MANAGER_TAB_ID]: DnsManagerTabComponent,
  },
  routes: { customer: [], admin: [] },
  navItems: { customer: [], admin: [] },
};
