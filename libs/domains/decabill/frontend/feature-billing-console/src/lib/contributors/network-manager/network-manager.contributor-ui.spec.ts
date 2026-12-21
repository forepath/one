import { NetworkManagerTabComponent } from './network-manager-tab/network-manager-tab.component';
import { networkManagerContributorUi } from './network-manager.contributor-ui';
import { NetworkManagerFacade } from './state/network-manager.facade';

describe('networkManagerContributorUi', () => {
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
