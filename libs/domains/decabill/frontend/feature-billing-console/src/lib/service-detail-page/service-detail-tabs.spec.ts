import { CONTAINER_MANAGER_TAB_ID } from '../contributors/container-manager/container-manager.constants';
import { collectContributorTabComponents } from '../contributors/contributor-ui.registry';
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

  it('uses i18n only for the details tab and API labels for contributors', () => {
    expect(resolveServiceDetailTabLabel({ id: DETAILS_TAB_ID, label: 'Details from API' }, 'Details')).toBe('Details');
    expect(resolveServiceDetailTabLabel({ id: CONTAINER_MANAGER_TAB_ID, label: 'Container Manager' }, 'Details')).toBe(
      'Container Manager',
    );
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
        label: 'Container Manager',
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
