import { collectContributorPages } from '../contributor-ui.registry';

import { InterconnectNetworkDetailPageComponent } from './interconnect-network-detail-page/interconnect-network-detail-page.component';
import { InterconnectNetworksPageComponent } from './interconnect-networks-page/interconnect-networks-page.component';
import { InterconnectTabComponent } from './interconnect-tab/interconnect-tab.component';
import { interconnectContributorUi } from './interconnect.contributor-ui';
import { InterconnectFacade } from './state/interconnect.facade';

describe('interconnectContributorUi', () => {
  it('registers the tab, the store slice and the setting labels', () => {
    expect(interconnectContributorUi.tabComponents).toEqual({ interconnect: InterconnectTabComponent });
    expect(interconnectContributorUi.ngrx?.facades).toEqual([InterconnectFacade]);
    expect(interconnectContributorUi.ngrx?.states.map((state) => state.name)).toEqual(['interconnect']);
    expect(Object.keys(interconnectContributorUi.ngrx?.effects ?? {})).toHaveLength(11);
    expect(Object.keys(interconnectContributorUi.settingLabels ?? {})).toEqual([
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

    for (const label of Object.values(interconnectContributorUi.settingLabels ?? {})) {
      expect(label.title).toBeTruthy();
      expect(label.description).toBeTruthy();
    }
  });

  it('registers the "networks" page in the customer and the admin area (list + detail)', () => {
    const pages = collectContributorPages([interconnectContributorUi]);

    expect(pages.customer['networks'].routes).toEqual([
      { path: '', component: InterconnectNetworksPageComponent },
      { path: ':networkId', component: InterconnectNetworkDetailPageComponent },
    ]);
    expect(pages.admin['networks'].routes).toEqual([
      { path: '', component: InterconnectNetworksPageComponent, data: { interconnectAdmin: true } },
      { path: ':networkId', component: InterconnectNetworkDetailPageComponent, data: { interconnectAdmin: true } },
    ]);
    expect(pages.customer['networks'].label).toBe('Networks');
    expect(pages.admin['networks'].title).toContain('all customers');
  });

  it('brings its notification presenters and sources', () => {
    expect(interconnectContributorUi.notificationPresenters).toBeDefined();
    expect(interconnectContributorUi.noticePresenters).toBeDefined();
    expect(interconnectContributorUi.notificationSources?.()).toHaveProperty('interconnect');
  });
});
