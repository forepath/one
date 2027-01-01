import type { ContributorUiModule } from '../contributor-ui.types';

import { DnsDomainDetailPageComponent } from './dns-domain-detail-page/dns-domain-detail-page.component';
import { DnsDomainsPageComponent } from './dns-domains-page/dns-domains-page.component';
import { DNS_MANAGER_SETTING_LABELS } from './dns-manager-settings-labels';
import { DnsManagerTabComponent } from './dns-manager-tab/dns-manager-tab.component';
import { DNS_DOMAINS_PAGE_ID, DNS_MANAGER_TAB_ID } from './dns-manager.constants';
import { dnsManagerNotificationPresenters } from './dns-manager.notifications';
import { dnsQuickSearchKinds } from './dns-manager.quick-search';

/**
 * DNS add-on: the "DNS" service tab and the customers' DNS page (signals + data-access services, no store state).
 * Admins have all zones under Administration → Providers → DNS; the entry under Extensions leads there.
 */
export const dnsManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: dnsQuickSearchKinds,
  tabComponents: {
    [DNS_MANAGER_TAB_ID]: DnsManagerTabComponent,
  },
  tabLabels: () => ({ [DNS_MANAGER_TAB_ID]: $localize`:@@decabillNotifications-sourceDnsManager:DNS` }),
  // Display name of the module's live notifications (`addon.notice`, `addon.action_performed`).
  notificationSources: () => ({ 'dns-manager': $localize`:@@decabillNotifications-sourceDnsManager:DNS` }),
  pages: {
    [DNS_DOMAINS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@decabillNotifications-sourceDnsManager:DNS`,
        title: $localize`:@@featureDnsManager-navDomainsTitle:DNS zones and subdomains of your services`,
        routes: [
          { path: '', component: DnsDomainsPageComponent },
          { path: ':domainId', component: DnsDomainDetailPageComponent },
        ],
      },
      {
        area: 'admin',
        label: $localize`:@@featureDnsZones-title:DNS zones`,
        title: $localize`:@@featureDnsManager-navAdminZonesTitle:DNS zones and domains of all customers`,
        routes: [{ path: '', pathMatch: 'full', redirectTo: '/administration/dns-zones' }],
      },
    ],
  },
  settingLabels: DNS_MANAGER_SETTING_LABELS,
  notificationPresenters: dnsManagerNotificationPresenters,
};
