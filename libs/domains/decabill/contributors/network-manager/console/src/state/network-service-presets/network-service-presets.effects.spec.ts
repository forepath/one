import { of, throwError } from 'rxjs';

import { NETWORK_SERVICE_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { NetworkServicePresetsService } from '../../services/network-service-presets.service';
import { createEffectBench, type EffectBench } from '../../testing/network-effects.testing';
import { SERVICE_PRESET } from '../../testing/network-presets.testing';
import type { NetworkServicePreset } from '../../types/network-presets.types';
import type { NetworkServicePresetChange } from '../../types/network-state.types';
import { loadNetworkIps } from '../network-ips/network-ips.actions';
import { loadNetworkOverview } from '../network-manager/network-manager.actions';

import {
  changeNetworkServicePreset,
  changeNetworkServicePresetFailure,
  changeNetworkServicePresetSuccess,
  clearNetworkServicePresets,
  enterNetworkServicePresets,
  loadNetworkServicePresets,
  loadNetworkServicePresetsFailure,
  loadNetworkServicePresetsSuccess,
} from './network-service-presets.actions';
import {
  changeNetworkServicePreset$,
  loadNetworkServicePresets$,
  loadNetworkServicePresetsOnEnter$,
  pollNetworkServicePresets$,
  reloadAfterNetworkServicePresetChange$,
  reloadAfterNetworkServicePresetFailure$,
} from './network-service-presets.effects';
import { initialNetworkServicePresetsState } from './network-service-presets.reducer';

const REF = { subscriptionId: 'sub', itemId: 'item', adminMode: false };

describe('network service preset effects', () => {
  const unreachable = throwError(() => ({ error: { message: 'unreachable' } }));
  const pending: NetworkServicePreset = { ...SERVICE_PRESET, state: 'pending' };
  const withPresets = (...assigned: NetworkServicePreset[]): object => ({
    ...initialNetworkServicePresetsState,
    ref: REF,
    data: { assigned, available: [] },
  });
  const data = { assigned: [SERVICE_PRESET], available: [] };
  let service: Record<'listPresets' | 'attachPreset' | 'saveOverrides' | 'updatePreset' | 'detachPreset', jest.Mock>;
  let bench: EffectBench;

  beforeEach(() => {
    service = {
      listPresets: jest.fn(() => of(data)),
      attachPreset: jest.fn(() => of({ ...SERVICE_PRESET, state: 'failed', error: 'Not reachable' })),
      saveOverrides: jest.fn(() => of(SERVICE_PRESET)),
      updatePreset: jest.fn(() => of(SERVICE_PRESET)),
      detachPreset: jest.fn(() => of(undefined)),
    };
    bench = createEffectBench(NETWORK_SERVICE_PRESETS_FEATURE_KEY, withPresets(SERVICE_PRESET), [
      { provide: NetworkServicePresetsService, useValue: service },
    ]);
  });

  afterEach(() => jest.useRealTimers());

  it('reads the presets of the service', () => {
    expect(
      bench.run(loadNetworkServicePresetsOnEnter$, enterNetworkServicePresets({ ref: REF, kind: 'firewall' })),
    ).toEqual([loadNetworkServicePresets({})]);
    expect(bench.run(loadNetworkServicePresets$, loadNetworkServicePresets({}))).toEqual([
      loadNetworkServicePresetsSuccess({ data }),
    ]);

    service.listPresets.mockReturnValue(unreachable);
    expect(bench.run(loadNetworkServicePresets$, loadNetworkServicePresets({ silent: true }))).toEqual([
      loadNetworkServicePresetsFailure({ error: 'unreachable', silent: true }),
    ]);
  });

  it('reads the rules again once the last preset is through', () => {
    bench.setState(withPresets(pending));

    expect(bench.run(loadNetworkServicePresets$, loadNetworkServicePresets({ silent: true }))).toEqual([
      loadNetworkServicePresetsSuccess({ data }),
      loadNetworkOverview({}),
    ]);
  });

  it('follows a rollout until it is through', () => {
    jest.useFakeTimers();
    bench.setState(withPresets(pending));

    const emitted = bench.run(pollNetworkServicePresets$, enterNetworkServicePresets({ ref: REF, kind: 'firewall' }));

    jest.advanceTimersByTime(5_000);
    expect(emitted).toEqual([loadNetworkServicePresets({ silent: true })]);

    bench.setState(withPresets(SERVICE_PRESET));
    jest.advanceTimersByTime(20_000);
    bench.setState(withPresets(pending));
    bench.send(clearNetworkServicePresets());
    jest.advanceTimersByTime(20_000);
    expect(emitted).toHaveLength(1);
  });

  it.each<[NetworkServicePresetChange, keyof typeof service, unknown[], string | null]>([
    [{ type: 'attach', presetId: 'p' }, 'attachPreset', ['p'], 'failed'],
    [
      { type: 'saveOverrides', assignmentId: 'a', overrides: { r: false } },
      'saveOverrides',
      ['a', { r: false }],
      'sync',
    ],
    [{ type: 'update', assignmentId: 'a' }, 'updatePreset', ['a'], 'sync'],
    [{ type: 'detach', assignmentId: 'a' }, 'detachPreset', ['a'], null],
  ])('sends %o', (change, method, args, state) => {
    expect(bench.run(changeNetworkServicePreset$, changeNetworkServicePreset({ change }))).toEqual([
      changeNetworkServicePresetSuccess({
        outcome: { type: change.type, state: state as never, error: state === 'failed' ? 'Not reachable' : null },
      }),
    ]);
    expect(service[method]).toHaveBeenCalledWith(REF, ...args);
  });

  it('reports a refused change and reads the list again, except after detaching', () => {
    service.detachPreset.mockReturnValue(unreachable);

    const refused = changeNetworkServicePresetFailure({ changeType: 'detach', error: 'unreachable' });

    expect(
      bench.run(
        changeNetworkServicePreset$,
        changeNetworkServicePreset({ change: { type: 'detach', assignmentId: 'a' } }),
      ),
    ).toEqual([refused]);
    expect(bench.run(reloadAfterNetworkServicePresetFailure$, refused)).toEqual([]);
    expect(
      bench.run(
        reloadAfterNetworkServicePresetFailure$,
        changeNetworkServicePresetFailure({ changeType: 'attach', error: 'x' }),
      ),
    ).toEqual([loadNetworkServicePresets({ silent: true })]);
  });

  it('reads everything that the preset touches after a change', () => {
    const changed = changeNetworkServicePresetSuccess({ outcome: { type: 'detach', state: null, error: null } });

    expect(bench.run(reloadAfterNetworkServicePresetChange$, changed)).toEqual([
      loadNetworkServicePresets({ silent: true }),
      loadNetworkOverview({}),
    ]);

    bench.setState({ ...withPresets(), kind: 'ips' });
    expect(bench.run(reloadAfterNetworkServicePresetChange$, changed)).toEqual([
      loadNetworkServicePresets({ silent: true }),
      loadNetworkIps(),
      loadNetworkOverview({}),
    ]);
  });
});
