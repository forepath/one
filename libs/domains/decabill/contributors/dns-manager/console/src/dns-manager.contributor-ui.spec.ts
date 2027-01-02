import { dnsAccountSectionUi, dnsZonePageUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { DnsDomainDetailPageComponent } from './components/dns-domain-detail-page/dns-domain-detail-page.component';
import { DnsDomainsListComponent } from './components/dns-domains-list/dns-domains-list.component';
import { DnsDomainsPageComponent } from './components/dns-domains-page/dns-domains-page.component';
import { DnsManagerTabComponent } from './components/dns-manager-tab/dns-manager-tab.component';
import dnsManager from './dns-manager.contributor-ui';

describe('DNS in the console', () => {
  const load = (area: string): Promise<unknown> | undefined =>
    dnsManager.routes?.find((route) => route.area === area)?.load();

  it('has the domains of the customer, and leads admins to the zones of the administration', async () => {
    // The admin list of the DNS zones is a tab of Providers.
    expect(await load('admin')).toEqual([{ path: '', pathMatch: 'full', redirectTo: '/administration/dns-zones' }]);
    expect(await load('customer')).toEqual([
      { path: '', component: DnsDomainsPageComponent },
      { path: ':domainId', component: DnsDomainDetailPageComponent },
    ]);
  });

  it('adds its tab to services and its parts to the pages of the host', async () => {
    const [tab] = listContributions(dnsManager, serviceTabUi);

    expect([tab.id, tab.label?.()]).toEqual(['dns-manager', 'DNS']);
    expect(await tab.load()).toBe(DnsManagerTabComponent);
    expect(await listContributions(dnsManager, dnsAccountSectionUi)[0].load()).toBe(DnsDomainsListComponent);
    expect(await listContributions(dnsManager, dnsZonePageUi)[0].load()).toBe(DnsDomainDetailPageComponent);
  });
});
