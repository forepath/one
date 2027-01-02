import { PRESET_DETAIL } from '../../testing/network-presets.testing';
import type { NetworkPresetService } from '../../types/network-presets.types';

import {
  assignNetworkPreset,
  changeNetworkPresetServicesFailure,
  changeNetworkPresetServicesSuccess,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  dismissNetworkPresetServicesOutcome,
  loadNetworkPresetChoiceSuccess,
  loadNetworkPresetServicesFailure,
  loadNetworkPresetServicesSuccess,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';
import { initialNetworkPresetServicesState, networkPresetServicesReducer } from './network-preset-services.reducer';

describe('networkPresetServicesReducer', () => {
  const services = [{ itemId: 'i' } as NetworkPresetService];
  const open = { ...initialNetworkPresetServicesState, isOpen: true, presetId: 'p', preset: PRESET_DETAIL, services };

  it('starts anew for every preset, but keeps what it showed while it closes', () => {
    expect(networkPresetServicesReducer(open, openNetworkPresetServices({ presetId: 'q', adminMode: true }))).toEqual({
      ...initialNetworkPresetServicesState,
      isOpen: true,
      presetId: 'q',
      adminMode: true,
    });
    expect(networkPresetServicesReducer({ ...open, busy: true }, closeNetworkPresetServices())).toEqual({
      ...open,
      isOpen: false,
    });
  });

  it('takes over the preset, the choice and the customer', () => {
    expect(
      networkPresetServicesReducer(
        initialNetworkPresetServicesState,
        loadNetworkPresetServicesSuccess({ preset: PRESET_DETAIL }),
      ).preset,
    ).toBe(PRESET_DETAIL);
    expect(networkPresetServicesReducer(open, chooseNetworkPresetCustomer({ userId: 'u' }))).toMatchObject({
      userId: 'u',
      services: [],
    });
    expect(
      networkPresetServicesReducer({ ...open, services: [] }, loadNetworkPresetChoiceSuccess({ services })).services,
    ).toBe(services);
    expect(networkPresetServicesReducer(open, loadNetworkPresetServicesFailure({ error: 'x' })).error).toBe('x');
  });

  it.each([assignNetworkPreset({ services }), resumeNetworkPresetRollout()])('follows $type to its end', (action) => {
    const outcome = { type: 'resumed' } as const;
    const busy = networkPresetServicesReducer({ ...open, error: 'old' }, action);
    const done = networkPresetServicesReducer(busy, changeNetworkPresetServicesSuccess({ outcome }));

    expect(busy).toMatchObject({ busy: true, error: null });
    expect(done).toMatchObject({ busy: false, outcome });
    expect(networkPresetServicesReducer(done, dismissNetworkPresetServicesOutcome()).outcome).toBeNull();
    expect(networkPresetServicesReducer(busy, changeNetworkPresetServicesFailure({ error: 'no' }))).toMatchObject({
      busy: false,
      error: 'no',
    });
  });
});
