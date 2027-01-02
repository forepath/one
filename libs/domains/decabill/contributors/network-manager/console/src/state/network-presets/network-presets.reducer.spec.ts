import { FIREWALL_PRESET } from '../../testing/network-presets.testing';

import {
  changeNetworkPreset,
  changeNetworkPresetFailure,
  changeNetworkPresetSuccess,
  clearNetworkPresets,
  dismissNetworkPresetOutcome,
  enterNetworkPresets,
  loadNetworkPresets,
  loadNetworkPresetsFailure,
  loadNetworkPresetsSuccess,
} from './network-presets.actions';
import { initialNetworkPresetsState, networkPresetsReducer } from './network-presets.reducer';

describe('networkPresetsReducer', () => {
  const loaded = { ...initialNetworkPresetsState, kind: 'firewall' as const, presets: [FIREWALL_PRESET] };
  const input = { version: 1, name: 'Web', description: '', rules: [] };

  it('starts anew for every page', () => {
    expect(networkPresetsReducer(loaded, enterNetworkPresets({ kind: 'ips', adminMode: true }))).toEqual({
      ...initialNetworkPresetsState,
      kind: 'ips',
      adminMode: true,
    });
    expect(networkPresetsReducer(loaded, clearNetworkPresets())).toEqual(initialNetworkPresetsState);
  });

  it('hides loading and errors of silent reads', () => {
    const loading = networkPresetsReducer(loaded, loadNetworkPresets({}));

    expect(loading.loading).toBe(true);
    expect(networkPresetsReducer(loaded, loadNetworkPresets({ silent: true })).loading).toBe(false);
    expect(networkPresetsReducer(loaded, loadNetworkPresetsFailure({ error: 'x', silent: true })).error).toBeNull();
    expect(networkPresetsReducer(loading, loadNetworkPresetsFailure({ error: 'x' }))).toMatchObject({
      loading: false,
      error: 'x',
    });
    expect(networkPresetsReducer(loading, loadNetworkPresetsSuccess({ presets: [] }))).toMatchObject({
      loading: false,
      presets: [],
    });
  });

  it('marks only the form as being saved', () => {
    const saving = networkPresetsReducer(
      loaded,
      changeNetworkPreset({ change: { type: 'update', presetId: 'p', input } }),
    );

    expect(saving.saving).toBe(true);
    expect(networkPresetsReducer(saving, changeNetworkPresetSuccess({ changeType: 'update' }))).toMatchObject({
      saving: false,
      outcome: 'update',
    });
    expect(
      networkPresetsReducer(loaded, changeNetworkPreset({ change: { type: 'delete', presetId: 'p' } })).saving,
    ).toBe(false);
  });

  it('keeps a failure until it was shown', () => {
    const failure = { type: 'create', error: 'refused' } as const;
    const failed = networkPresetsReducer({ ...loaded, saving: true }, changeNetworkPresetFailure({ failure }));

    expect(failed).toMatchObject({ saving: false, failure });
    expect(networkPresetsReducer(failed, dismissNetworkPresetOutcome()).failure).toBeNull();
  });
});
