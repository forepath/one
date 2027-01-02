import { serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectTabComponent } from './components/interconnect-tab/interconnect-tab.component';
import interconnect from './interconnect.contributor-ui';
import { InterconnectNetworkDetailPageComponent } from './pages/interconnect-network-detail-page/interconnect-network-detail-page.component';
import { InterconnectNetworksPageComponent } from './pages/interconnect-networks-page/interconnect-networks-page.component';

describe('interconnect contributor', () => {
  it('has the pages of the networks in both areas (list and detail)', async () => {
    const pages = interconnect.routes ?? [];
    const [customer, admin] = await Promise.all(pages.map((page) => page.load()));

    expect(pages.map((page) => [page.id, page.area, page.label?.(), page.title?.()])).toEqual([
      ['networks', 'customer', 'Networks', 'Private networks between your services'],
      ['networks', 'admin', 'Networks', 'Private networks of all customers (Interconnect)'],
    ]);
    expect(customer).toEqual([
      { path: '', component: InterconnectNetworksPageComponent },
      { path: ':networkId', component: InterconnectNetworkDetailPageComponent },
    ]);
    expect(admin).toEqual([
      { path: '', component: InterconnectNetworksPageComponent, data: { interconnectAdmin: true } },
      { path: ':networkId', component: InterconnectNetworkDetailPageComponent, data: { interconnectAdmin: true } },
    ]);
  });

  it('brings the tab of a service and its state', async () => {
    const [tab] = listContributions(interconnect, serviceTabUi);

    expect(tab.id).toBe('interconnect');
    await expect(tab.load()).resolves.toBe(InterconnectTabComponent);
    await expect(interconnect.state?.()).resolves.toHaveLength(6);
  });

  it('opens a network from the quick search', () => {
    const kinds = interconnect.quickSearch?.() ?? {};

    expect(Object.keys(kinds)).toEqual(['interconnect.network']);
    expect(kinds['interconnect.network'].label).toBe('Networks');
  });

  it('names itself and every setting', () => {
    const settings = interconnect.labels?.settings ?? {};

    expect(interconnect.displayName()).toBe('Interconnect');
    expect(Object.keys(settings)).toEqual([
      'BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER',
      'BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK',
      'BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK',
      'BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER',
      'BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER',
      'BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK',
      'BILLING_INTERCONNECT_OVERLAY_POOL_V4',
      'BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH',
      'BILLING_INTERCONNECT_IPV6_ULA',
      'BILLING_INTERCONNECT_PORT_RANGE_START',
      'BILLING_INTERCONNECT_PORT_RANGE_END',
      'BILLING_INTERCONNECT_ASN_RANGE_START',
      'BILLING_INTERCONNECT_ASN_RANGE_END',
      'BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED',
      'BILLING_INTERCONNECT_PEERING_ENABLED',
      'BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS',
      'BILLING_INTERCONNECT_COLLECT_INTERVAL',
      'BILLING_INTERCONNECT_COLLECT_CONCURRENCY',
      'BILLING_INTERCONNECT_RECONCILE_INTERVAL',
      'BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS',
      'BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS',
    ]);

    for (const label of Object.values(settings)) {
      expect(label.title).toBeTruthy();
      expect(label.description).toBeTruthy();
    }
  });
});
