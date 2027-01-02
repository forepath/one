import { of, throwError } from 'rxjs';

import { NETWORK_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { NetworkPresetsService } from '../../services/network-presets.service';
import { createEffectBench, type EffectBench } from '../../testing/network-effects.testing';
import { FIREWALL_PRESET } from '../../testing/network-presets.testing';
import type { NetworkPresetChange } from '../../types/network-state.types';

import {
  changeNetworkPreset,
  changeNetworkPresetFailure,
  changeNetworkPresetSuccess,
  clearNetworkPresets,
  enterNetworkPresets,
  loadNetworkPresets,
  loadNetworkPresetsFailure,
  loadNetworkPresetsSuccess,
} from './network-presets.actions';
import {
  changeNetworkPreset$,
  loadNetworkPresets$,
  loadNetworkPresetsOnEnter$,
  pollNetworkPresets$,
  reloadNetworkPresetsAfterChange$,
} from './network-presets.effects';
import { initialNetworkPresetsState } from './network-presets.reducer';

describe('network preset effects', () => {
  const unreachable = throwError(() => ({ error: { message: 'unreachable' } }));
  const state = { ...initialNetworkPresetsState, kind: 'firewall', adminMode: true, presets: [FIREWALL_PRESET] };
  const enter = enterNetworkPresets({ kind: 'firewall', adminMode: true });
  let service: Record<'listPresets' | 'createPreset' | 'updatePreset' | 'deletePreset' | 'resumeRollout', jest.Mock>;
  let bench: EffectBench;

  beforeEach(() => {
    service = {
      listPresets: jest.fn(() => of([FIREWALL_PRESET])),
      createPreset: jest.fn(() => of(FIREWALL_PRESET)),
      updatePreset: jest.fn(() => of(FIREWALL_PRESET)),
      deletePreset: jest.fn(() => of(undefined)),
      resumeRollout: jest.fn(() => of(undefined)),
    };
    bench = createEffectBench(NETWORK_PRESETS_FEATURE_KEY, state, [
      { provide: NetworkPresetsService, useValue: service },
    ]);
  });

  afterEach(() => jest.useRealTimers());

  it('reads the presets of the page', () => {
    expect(bench.run(loadNetworkPresetsOnEnter$, enter)).toEqual([loadNetworkPresets({})]);
    expect(bench.run(loadNetworkPresets$, loadNetworkPresets({}))).toEqual([
      loadNetworkPresetsSuccess({ presets: [FIREWALL_PRESET] }),
    ]);
    expect(service.listPresets).toHaveBeenCalledWith('firewall', true);

    service.listPresets.mockReturnValue(unreachable);
    expect(bench.run(loadNetworkPresets$, loadNetworkPresets({}))).toEqual([
      loadNetworkPresetsFailure({ error: 'unreachable', silent: undefined }),
    ]);
  });

  it('follows a running rollout', () => {
    jest.useFakeTimers();

    const emitted = bench.run(pollNetworkPresets$, enter);

    jest.advanceTimersByTime(20_000);
    expect(emitted).toEqual([]);

    bench.setState({ ...state, presets: [{ ...FIREWALL_PRESET, rolloutState: 'running' }] });
    jest.advanceTimersByTime(5_000);
    expect(emitted).toEqual([loadNetworkPresets({ silent: true })]);

    bench.send(clearNetworkPresets());
    jest.advanceTimersByTime(20_000);
    expect(emitted).toHaveLength(1);
  });

  it.each<[NetworkPresetChange, keyof typeof service, unknown[]]>([
    [
      { type: 'create', input: { kind: 'firewall', name: 'Web', description: '', rules: [] } },
      'createPreset',
      [{ kind: 'firewall', name: 'Web', description: '', rules: [] }],
    ],
    [
      { type: 'update', presetId: 'p', input: { version: 1, name: 'Web', description: '', rules: [] } },
      'updatePreset',
      ['p', { version: 1, name: 'Web', description: '', rules: [] }],
    ],
    [{ type: 'delete', presetId: 'p' }, 'deletePreset', ['p']],
    [{ type: 'resume', presetId: 'p' }, 'resumeRollout', ['p']],
  ])('sends %o', (change, method, args) => {
    const changed = changeNetworkPresetSuccess({ changeType: change.type });

    expect(bench.run(changeNetworkPreset$, changeNetworkPreset({ change }))).toEqual([changed]);
    expect(service[method]).toHaveBeenCalledWith(...args, true);
    expect(bench.run(reloadNetworkPresetsAfterChange$, changed)).toEqual([loadNetworkPresets({})]);
  });

  it('reports what was refused', () => {
    service.deletePreset.mockReturnValue(unreachable);

    expect(bench.run(changeNetworkPreset$, changeNetworkPreset({ change: { type: 'delete', presetId: 'p' } }))).toEqual(
      [changeNetworkPresetFailure({ failure: { type: 'delete', error: 'unreachable' } })],
    );
  });
});
