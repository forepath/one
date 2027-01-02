import {
  defineDecabillContributorUi,
  dnsAccountSectionUi,
  dnsZonePageUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';

import { DNS_DOMAINS_PAGE_ID, DNS_MANAGER_KEY, DNS_MANAGER_TAB_ID } from './constants/dns-manager.constants';
import { dnsQuickSearchKinds } from './labels/dns-manager-quick-search.labels';
import { DNS_MANAGER_SETTING_LABELS } from './labels/dns-manager-settings.labels';
import { dnsManagerNotices } from './labels/dns-manager.notices';

/**
 * DNS add-on: the "DNS" service tab and the customers' DNS page. Admins have all zones under Administration →
 * Providers → DNS; the entry under Extensions leads there.
 */
export default defineDecabillContributorUi({
  key: DNS_MANAGER_KEY,
  displayName: () => $localize`:@@dns-manager-displayName:DNS`,
  state: () => import('./constants/dns-manager-state.constants').then(({ DNS_MANAGER_STATE }) => DNS_MANAGER_STATE),
  labels: { settings: DNS_MANAGER_SETTING_LABELS },
  routes: [
    {
      id: DNS_DOMAINS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@dns-manager-displayName:DNS`,
      title: () => $localize`:@@dns-manager-navDomainsTitle:DNS zones and subdomains of your services`,
      load: async () => [
        {
          path: '',
          component: (await import('./components/dns-domains-page/dns-domains-page.component')).DnsDomainsPageComponent,
        },
        {
          path: ':domainId',
          component: (await import('./components/dns-domain-detail-page/dns-domain-detail-page.component'))
            .DnsDomainDetailPageComponent,
        },
      ],
    },
    {
      id: DNS_DOMAINS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@dns-manager-zone-title:DNS zones`,
      title: () => $localize`:@@dns-manager-navAdminZonesTitle:DNS zones and domains of all customers`,
      load: async () => [{ path: '', pathMatch: 'full', redirectTo: '/administration/dns-zones' }],
    },
  ],
  notices: dnsManagerNotices,
  quickSearch: dnsQuickSearchKinds,
  contributes: [
    serviceTabUi({
      id: DNS_MANAGER_TAB_ID,
      label: () => $localize`:@@dns-manager-displayName:DNS`,
      load: () =>
        import('./components/dns-manager-tab/dns-manager-tab.component').then(
          (component) => component.DnsManagerTabComponent,
        ),
    }),
    dnsAccountSectionUi({
      load: () =>
        import('./components/dns-domains-list/dns-domains-list.component').then(
          (component) => component.DnsDomainsListComponent,
        ),
    }),
    dnsZonePageUi({
      load: () =>
        import('./components/dns-domain-detail-page/dns-domain-detail-page.component').then(
          (component) => component.DnsDomainDetailPageComponent,
        ),
    }),
  ],
});
