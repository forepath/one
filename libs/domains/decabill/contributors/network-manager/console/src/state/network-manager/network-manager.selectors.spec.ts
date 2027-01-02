import { NETWORK_MANAGER_FEATURE_KEY } from '../../constants/network-manager.constants';
import { OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkManagerOverview, NetworkManagerViewRef } from '../../types/network-manager.types';

import { initialNetworkManagerState } from './network-manager.reducer';
import {
  selectNetworkManagerBusy,
  selectNetworkManagerInterface,
  selectNetworkManagerToolingMissing,
  selectNetworkManagerWritable,
} from './network-manager.selectors';

describe('network manager selectors', () => {
  const root = (overview: NetworkManagerOverview | null, selected: NetworkManagerViewRef | null = null): object => ({
    [NETWORK_MANAGER_FEATURE_KEY]: { ...initialNetworkManagerState, overview, selected },
  });

  it('allow changes only with the tooling and write access', () => {
    expect(selectNetworkManagerWritable(root(OVERVIEW))).toBe(true);
    expect(selectNetworkManagerWritable(root(null))).toBe(false);
    expect(selectNetworkManagerWritable(root({ ...OVERVIEW, readOnly: true }))).toBe(false);
    expect(selectNetworkManagerWritable(root({ ...OVERVIEW, toolingInstalled: false }))).toBe(false);
    expect(selectNetworkManagerWritable(root({ ...OVERVIEW, toolingBusy: true }))).toBe(false);
  });

  it('tell when the tooling is missing or being installed', () => {
    expect(selectNetworkManagerToolingMissing(root(null))).toBe(false);
    expect(selectNetworkManagerToolingMissing(root(OVERVIEW))).toBe(false);
    expect(selectNetworkManagerToolingMissing(root({ ...OVERVIEW, toolingInstalled: false }))).toBe(true);
    expect(selectNetworkManagerToolingMissing(root({ ...OVERVIEW, toolingBusy: true }))).toBe(true);
  });

  it('find the open interface', () => {
    expect(selectNetworkManagerInterface(root(OVERVIEW, { type: 'interface', id: 'eth0' }))?.name).toBe('eth0');
    expect(selectNetworkManagerInterface(root(OVERVIEW, { type: 'interface', id: 'gone' }))).toBeNull();
    expect(selectNetworkManagerInterface(root(OVERVIEW, { type: 'routes' }))).toBeNull();
  });

  it('are busy while a change is applied', () => {
    expect(selectNetworkManagerBusy(root(null))).toBe(false);
    expect(
      selectNetworkManagerBusy({
        [NETWORK_MANAGER_FEATURE_KEY]: { ...initialNetworkManagerState, pendingChange: 'addRule' },
      }),
    ).toBe(true);
  });
});
