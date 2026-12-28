import { CONTAINER_MANAGER_TAB_ID } from '../contributors/container-manager/container-manager.constants';
import { collectContributorTabComponents, collectContributorTabLabels } from '../contributors/contributor-ui.registry';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';

import { SERVICE_DETAIL_TAB_REGISTRY } from './service-detail-addon-tab.registry';
import { DETAILS_TAB_ID, resolveServiceDetailTabLabel } from './service-detail-tabs';

describe('service detail contributor UI host merge', () => {
  it('registers Container Manager from first-party contributor modules', () => {
    expect(SERVICE_DETAIL_TAB_REGISTRY[CONTAINER_MANAGER_TAB_ID]).toBeDefined();
    expect(collectContributorTabComponents(FIRST_PARTY_CONTRIBUTOR_UI_MODULES)[CONTAINER_MANAGER_TAB_ID]).toBe(
      SERVICE_DETAIL_TAB_REGISTRY[CONTAINER_MANAGER_TAB_ID],
    );
  });

  it('uses localized contributor names and falls back to the API label', () => {
    expect(resolveServiceDetailTabLabel({ id: DETAILS_TAB_ID, label: 'Details from API' }, 'Details')).toBe('Details');
    expect(resolveServiceDetailTabLabel({ id: CONTAINER_MANAGER_TAB_ID, label: 'Containers' }, 'Details')).toBe(
      'Containers',
    );
    expect(
      resolveServiceDetailTabLabel({ id: 'network-manager', label: 'Network' }, 'Details', 'Node agent', {
        'network-manager': 'Netzwerk',
      }),
    ).toBe('Netzwerk');
    expect(collectContributorTabLabels(FIRST_PARTY_CONTRIBUTOR_UI_MODULES)).toMatchObject({
      'dns-manager': 'DNS',
      'container-manager': 'Containers',
      'update-manager': 'Updates',
      'network-manager': 'Network',
    });
    expect(resolveServiceDetailTabLabel({ id: 'acme-ops', label: 'Acme Ops' }, 'Details')).toBe('Acme Ops');
  });
});

describe('withBuiltInServiceTabs', () => {
  it('adds the Node agent tab only for services with an agent, after the contributor tabs', async () => {
    const { withBuiltInServiceTabs, sortServiceDetailTabs, parseServiceDetailTabId, NODE_AGENT_TAB_ID } = await import(
      './service-detail-tabs'
    );
    const tabs = [
      { id: 'details', label: 'Details', order: 0, moduleKey: null, source: 'details' as const },
      {
        id: 'container-manager',
        label: 'Containers',
        order: 100,
        moduleKey: 'container-manager',
        source: 'addon' as const,
      },
    ];

    expect(withBuiltInServiceTabs(tabs, false).map((t) => t.id)).toEqual(['details', 'container-manager']);
    expect(sortServiceDetailTabs(withBuiltInServiceTabs(tabs, true)).map((t) => t.id)).toEqual([
      'details',
      'container-manager',
      NODE_AGENT_TAB_ID,
    ]);
    expect(withBuiltInServiceTabs(null, true).map((t) => t.id)).toEqual(['details', NODE_AGENT_TAB_ID]);
    expect(parseServiceDetailTabId('node-agent', withBuiltInServiceTabs(tabs, true))).toBe(NODE_AGENT_TAB_ID);
    expect(parseServiceDetailTabId('node-agent', withBuiltInServiceTabs(tabs, false))).toBe('details');
  });
});
