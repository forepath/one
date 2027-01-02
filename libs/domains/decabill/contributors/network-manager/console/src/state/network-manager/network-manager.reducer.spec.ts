import { OVERVIEW } from '../../testing/network-manager.testing';

import {
  applyNetworkChange,
  applyNetworkChangeFailure,
  applyNetworkChangeSuccess,
  clearNetworkChangeNotice,
  enterNetworkManager,
  loadNetworkOverview,
  loadNetworkOverviewFailure,
  loadNetworkOverviewSuccess,
  runNetworkTooling,
  runNetworkToolingStarted,
  selectNetworkView,
} from './network-manager.actions';
import { initialNetworkManagerState, networkManagerReducer } from './network-manager.reducer';

describe('networkManagerReducer', () => {
  const entered = networkManagerReducer(
    initialNetworkManagerState,
    enterNetworkManager({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }),
  );

  it('enters with the firewall selected', () => {
    expect(entered).toMatchObject({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      adminMode: true,
      selected: { type: 'firewall' },
    });
  });

  it('loads (silent reloads keep the view) and fails', () => {
    const loading = networkManagerReducer(entered, loadNetworkOverview({}));

    expect(loading.loading).toBe(true);

    const loaded = networkManagerReducer(loading, loadNetworkOverviewSuccess({ overview: OVERVIEW }));

    expect(loaded).toMatchObject({ loading: false, overview: OVERVIEW, error: null });
    expect(networkManagerReducer(loaded, loadNetworkOverview({ silent: true })).loading).toBe(false);
    expect(networkManagerReducer(loaded, loadNetworkOverviewFailure({ error: 'x' }))).toMatchObject({
      error: 'x',
      loading: false,
    });
  });

  it('falls back to the firewall when the selected interface disappears', () => {
    const selected = networkManagerReducer(entered, selectNetworkView({ ref: { type: 'interface', id: 'wg0' } }));

    expect(networkManagerReducer(selected, loadNetworkOverviewSuccess({ overview: OVERVIEW })).selected).toEqual({
      type: 'firewall',
    });

    const eth0 = networkManagerReducer(entered, selectNetworkView({ ref: { type: 'interface', id: 'eth0' } }));

    expect(networkManagerReducer(eth0, loadNetworkOverviewSuccess({ overview: OVERVIEW })).selected).toEqual({
      type: 'interface',
      id: 'eth0',
    });
  });

  it('tracks changes and their outcome', () => {
    const pending = networkManagerReducer(entered, applyNetworkChange({ change: { type: 'disableFirewall' } }));

    expect(pending.pendingChange).toBe('disableFirewall');

    const done = networkManagerReducer(
      pending,
      applyNetworkChangeSuccess({ result: { changeId: 'c1', status: 'rollback_pending' }, kind: 'disableFirewall' }),
    );

    expect(done).toMatchObject({ pendingChange: null, lastChange: { changeId: 'c1', status: 'rollback_pending' } });
    expect(networkManagerReducer(done, clearNetworkChangeNotice()).lastChange).toBeNull();
    expect(networkManagerReducer(pending, applyNetworkChangeFailure({ error: 'nope' }))).toMatchObject({
      pendingChange: null,
      actionError: 'nope',
    });
  });

  it('marks the tooling busy once an install started', () => {
    const loaded = networkManagerReducer(entered, loadNetworkOverviewSuccess({ overview: OVERVIEW }));
    const requested = networkManagerReducer(loaded, runNetworkTooling());

    expect(requested.toolingRequested).toBe(true);
    expect(networkManagerReducer(requested, runNetworkToolingStarted()).overview?.toolingBusy).toBe(true);
  });
});
