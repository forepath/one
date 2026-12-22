import type { ContributorUiModule } from '../contributor-ui.types';

import { DnsManagerTabComponent } from './dns-manager-tab/dns-manager-tab.component';
import { DNS_MANAGER_TAB_ID } from './dns-manager.constants';

/** DNS Manager add-on: "DNS" service tab (signals + data-access services, no store state). */
export const dnsManagerContributorUi: ContributorUiModule = {
  tabComponents: {
    [DNS_MANAGER_TAB_ID]: DnsManagerTabComponent,
  },
  // Display name of the module's live notifications (`addon.notice`, `addon.action_performed`).
  notificationSources: () => ({ 'dns-manager': $localize`:@@decabillNotifications-sourceDnsManager:DNS Manager` }),
  routes: { customer: [], admin: [] },
  navItems: { customer: [], admin: [] },
};
