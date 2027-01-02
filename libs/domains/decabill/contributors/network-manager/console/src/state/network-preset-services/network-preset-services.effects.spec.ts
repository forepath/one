import { of, throwError } from 'rxjs';

import { NETWORK_PRESET_SERVICES_FEATURE_KEY } from '../../constants/network-manager.constants';
import { NetworkPresetsService } from '../../services/network-presets.service';
import { createEffectBench, type EffectBench } from '../../testing/network-effects.testing';
import { PRESET_DETAIL } from '../../testing/network-presets.testing';
import type { NetworkPresetService } from '../../types/network-presets.types';
import { loadNetworkPresets } from '../network-presets/network-presets.actions';

import {
  assignNetworkPreset,
  changeNetworkPresetServicesFailure,
  changeNetworkPresetServicesSuccess,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  loadNetworkPresetChoice,
  loadNetworkPresetChoiceSuccess,
  loadNetworkPresetServices,
  loadNetworkPresetServicesFailure,
  loadNetworkPresetServicesSuccess,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';
import {
  assignNetworkPreset$,
  loadNetworkPresetChoice$,
  loadNetworkPresetChoiceOfCustomer$,
  loadNetworkPresetServices$,
  loadNetworkPresetServicesOnOpen$,
  pollNetworkPresetServices$,
  reloadAfterNetworkPresetServicesChange$,
  resumeNetworkPresetRollout$,
} from './network-preset-services.effects';
import { initialNetworkPresetServicesState } from './network-preset-services.reducer';

describe('network preset service effects', () => {
  const unreachable = throwError(() => ({ error: { message: 'unreachable' } }));
  const services = [{ itemId: 'i' } as NetworkPresetService];
  const provided = { ...PRESET_DETAIL, userId: null };
  const state = { ...initialNetworkPresetServicesState, isOpen: true, presetId: 'p' };
  const open = openNetworkPresetServices({ presetId: 'p', adminMode: false });
  const refused = changeNetworkPresetServicesFailure({ error: 'unreachable' });
  let service: Record<'getPreset' | 'listServices' | 'assignPreset' | 'resumeRollout', jest.Mock>;
  let bench: EffectBench;

  beforeEach(() => {
    service = {
      getPreset: jest.fn(() => of(provided)),
      listServices: jest.fn(() => of(services)),
      assignPreset: jest.fn(() => of({ assigned: 1, skipped: 2 })),
      resumeRollout: jest.fn(() => of(undefined)),
    };
    bench = createEffectBench(NETWORK_PRESET_SERVICES_FEATURE_KEY, state, [
      { provide: NetworkPresetsService, useValue: service },
    ]);
  });

  afterEach(() => jest.useRealTimers());

  it('reads the preset and the own services when the dialog opens', () => {
    expect(bench.run(loadNetworkPresetServicesOnOpen$, open)).toEqual([
      loadNetworkPresetServices({ withChoice: true }),
    ]);
    expect(bench.run(loadNetworkPresetServices$, loadNetworkPresetServices({ withChoice: true }))).toEqual([
      loadNetworkPresetServicesSuccess({ preset: provided }),
      loadNetworkPresetChoice({ userId: undefined }),
    ]);
    expect(bench.run(loadNetworkPresetServices$, loadNetworkPresetServices({ withChoice: false }))).toEqual([
      loadNetworkPresetServicesSuccess({ preset: provided }),
    ]);
  });

  it('offers admins services only once the customer is known', () => {
    const load = loadNetworkPresetServices({ withChoice: true });

    bench.setState({ ...state, adminMode: true });
    expect(bench.run(loadNetworkPresetServices$, load)).toEqual([
      loadNetworkPresetServicesSuccess({ preset: provided }),
    ]);

    bench.setState({ ...state, adminMode: true, userId: 'chosen' });
    expect(bench.run(loadNetworkPresetServices$, load)[1]).toEqual(loadNetworkPresetChoice({ userId: 'chosen' }));

    service.getPreset.mockReturnValue(of({ ...provided, userId: 'owner' }));
    expect(bench.run(loadNetworkPresetServices$, load)[1]).toEqual(loadNetworkPresetChoice({ userId: 'owner' }));
  });

  it('reads the services of the chosen customer', () => {
    bench.setState({ ...state, adminMode: true });

    expect(
      bench.run(
        loadNetworkPresetChoiceOfCustomer$,
        chooseNetworkPresetCustomer({ userId: '' }),
        chooseNetworkPresetCustomer({ userId: 'u' }),
      ),
    ).toEqual([loadNetworkPresetChoice({ userId: 'u' })]);
    expect(bench.run(loadNetworkPresetChoice$, loadNetworkPresetChoice({ userId: 'u' }))).toEqual([
      loadNetworkPresetChoiceSuccess({ services }),
    ]);
    expect(service.listServices).toHaveBeenCalledWith(true, 'u');
  });

  it('reports what cannot be read', () => {
    const failure = loadNetworkPresetServicesFailure({ error: 'unreachable' });

    service.getPreset.mockReturnValue(unreachable);
    service.listServices.mockReturnValue(unreachable);

    expect(bench.run(loadNetworkPresetServices$, loadNetworkPresetServices({ withChoice: true }))).toEqual([failure]);
    expect(bench.run(loadNetworkPresetChoice$, loadNetworkPresetChoice({}))).toEqual([failure]);
  });

  it('follows the rollout until the dialog closes', () => {
    jest.useFakeTimers();

    const assignments = [{ ...PRESET_DETAIL.assignments[0], state: 'pending' }];
    const emitted = bench.run(pollNetworkPresetServices$, open);

    jest.advanceTimersByTime(20_000);
    expect(emitted).toEqual([]);

    bench.setState({ ...state, preset: { ...provided, assignments } });
    jest.advanceTimersByTime(5_000);
    expect(emitted).toEqual([loadNetworkPresetServices({ withChoice: false })]);

    bench.send(closeNetworkPresetServices());
    jest.advanceTimersByTime(20_000);
    expect(emitted).toHaveLength(1);
  });

  it('applies the preset and resumes its rollout', () => {
    expect(bench.run(assignNetworkPreset$, assignNetworkPreset({ services }))).toEqual([
      changeNetworkPresetServicesSuccess({ outcome: { type: 'assigned', assigned: 1, skipped: 2 } }),
    ]);
    expect(service.assignPreset).toHaveBeenCalledWith('p', services, false);
    expect(bench.run(resumeNetworkPresetRollout$, resumeNetworkPresetRollout())).toEqual([
      changeNetworkPresetServicesSuccess({ outcome: { type: 'resumed' } }),
    ]);

    service.assignPreset.mockReturnValue(unreachable);
    service.resumeRollout.mockReturnValue(unreachable);
    expect(bench.run(assignNetworkPreset$, assignNetworkPreset({ services }))).toEqual([refused]);
    expect(bench.run(resumeNetworkPresetRollout$, resumeNetworkPresetRollout())).toEqual([refused]);
  });

  it('reads the dialog and the list of the page again after a change', () => {
    expect(
      bench.run(
        reloadAfterNetworkPresetServicesChange$,
        changeNetworkPresetServicesSuccess({ outcome: { type: 'assigned', assigned: 1, skipped: 0 } }),
        changeNetworkPresetServicesSuccess({ outcome: { type: 'resumed' } }),
      ),
    ).toEqual([
      loadNetworkPresetServices({ withChoice: true }),
      loadNetworkPresets({}),
      loadNetworkPresetServices({ withChoice: false }),
      loadNetworkPresets({}),
    ]);
  });
});
