import type { ContributorPage } from '../contributor-ui.types';

import { NetworkManagerTabComponent } from './network-manager-tab/network-manager-tab.component';
import { networkManagerContributorUi } from './network-manager.contributor-ui';
import { NetworkPresetsPageComponent } from './network-presets-page/network-presets-page.component';
import { NetworkManagerFacade } from './state/network-manager.facade';

describe('networkManagerContributorUi', () => {
  it.each([
    ['firewall-presets', 'firewall'],
    ['ips-presets', 'ips'],
  ])('registers the %s page for customers and admins', (id, kind) => {
    const pages = networkManagerContributorUi.pages?.[id] as ContributorPage[];

    expect(pages.map((page) => page.area)).toEqual(['customer', 'admin']);
    expect(pages.map((page) => page.routes[0])).toEqual([
      { path: '', component: NetworkPresetsPageComponent, data: { networkPresetKind: kind } },
      { path: '', component: NetworkPresetsPageComponent, data: { networkPresetKind: kind, networkAdmin: true } },
    ]);
  });

  it('presents every module notice with a link to the tab', () => {
    const presenters = networkManagerContributorUi.noticePresenters?.({
      serviceLink: jest.fn(() => ({ commands: ['/service'] })),
    } as never);

    expect(Object.keys(presenters ?? {})).toEqual([
      'network_manager.ips_inactive',
      'network_manager.ips_setup_failed',
      'network_manager.preset_failed',
      'network_manager.ips_inactive.resolved',
      'network_manager.ips_setup_failed.resolved',
      'network_manager.preset_failed.resolved',
    ]);
    expect(Object.values(presenters ?? {}).every((presenter) => typeof presenter.link === 'function')).toBe(true);
  });

  it('registers the tab, the store slice and the setting labels', () => {
    expect(networkManagerContributorUi.tabComponents).toEqual({ 'network-manager': NetworkManagerTabComponent });
    expect(networkManagerContributorUi.ngrx?.facades).toEqual([NetworkManagerFacade]);
    expect(networkManagerContributorUi.ngrx?.states.map((state) => state.name)).toEqual(['networkManager']);
    expect(Object.keys(networkManagerContributorUi.ngrx?.effects ?? {})).toHaveLength(6);
    expect(Object.keys(networkManagerContributorUi.settingLabels ?? {})).toEqual([
      'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
      'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
      'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    ]);
  });
});
