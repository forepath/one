import { SERVICE_PRESET } from '../../testing/network-presets.testing';

import {
  changeNetworkServicePreset,
  changeNetworkServicePresetFailure,
  changeNetworkServicePresetSuccess,
  clearNetworkServicePresets,
  dismissNetworkServicePresetOutcome,
  enterNetworkServicePresets,
  loadNetworkServicePresets,
  loadNetworkServicePresetsFailure,
  loadNetworkServicePresetsSuccess,
} from './network-service-presets.actions';
import { initialNetworkServicePresetsState, networkServicePresetsReducer } from './network-service-presets.reducer';

describe('networkServicePresetsReducer', () => {
  const ref = { subscriptionId: 'sub', itemId: 'item', adminMode: false };
  const data = { assigned: [SERVICE_PRESET], available: [] };
  const loaded = { ...initialNetworkServicePresetsState, ref, data };

  it('starts anew for every service and kind', () => {
    expect(networkServicePresetsReducer(loaded, enterNetworkServicePresets({ ref, kind: 'ips' }))).toEqual({
      ...initialNetworkServicePresetsState,
      ref,
      kind: 'ips',
    });
    expect(networkServicePresetsReducer(loaded, clearNetworkServicePresets())).toEqual(
      initialNetworkServicePresetsState,
    );
  });

  it('shows loading and errors only for the first read', () => {
    const loading = networkServicePresetsReducer(loaded, loadNetworkServicePresets({}));

    expect(loading.loading).toBe(true);
    expect(networkServicePresetsReducer(loaded, loadNetworkServicePresets({ silent: true })).loading).toBe(false);
    expect(
      networkServicePresetsReducer(loading, loadNetworkServicePresetsFailure({ error: 'x', silent: true })).error,
    ).toBeNull();
    expect(networkServicePresetsReducer(loading, loadNetworkServicePresetsFailure({ error: 'x' }))).toMatchObject({
      loading: false,
      error: 'x',
    });
    expect(networkServicePresetsReducer(loading, loadNetworkServicePresetsSuccess({ data }))).toMatchObject({
      loading: false,
      data,
    });
  });

  it('follows a change to its end', () => {
    const outcome = { type: 'attach', state: 'sync', error: null } as const;
    const busy = networkServicePresetsReducer(
      loaded,
      changeNetworkServicePreset({ change: { type: 'attach', presetId: 'p' } }),
    );
    const done = networkServicePresetsReducer(busy, changeNetworkServicePresetSuccess({ outcome }));
    const failed = networkServicePresetsReducer(
      busy,
      changeNetworkServicePresetFailure({ changeType: 'attach', error: 'refused' }),
    );

    expect(busy.busy).toBe(true);
    expect(done).toMatchObject({ busy: false, outcome });
    expect(failed).toMatchObject({ busy: false, actionError: 'refused' });
    expect(networkServicePresetsReducer(done, dismissNetworkServicePresetOutcome()).outcome).toBeNull();
    expect(networkServicePresetsReducer(failed, dismissNetworkServicePresetOutcome()).actionError).toBeNull();
  });
});
