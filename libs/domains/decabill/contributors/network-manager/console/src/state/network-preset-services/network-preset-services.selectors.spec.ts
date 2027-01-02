import { NETWORK_PRESET_SERVICES_FEATURE_KEY } from '../../constants/network-manager.constants';
import { PRESET_DETAIL } from '../../testing/network-presets.testing';
import type { NetworkPresetDetail, NetworkPresetService, NetworkPresetState } from '../../types/network-presets.types';

import { initialNetworkPresetServicesState, type NetworkPresetServicesState } from './network-preset-services.reducer';
import {
  selectNetworkAssignableServices,
  selectNetworkCanResumeRollout,
  selectNetworkChoosesCustomer,
  selectNetworkFollowsRollout,
} from './network-preset-services.selectors';

describe('network preset service selectors', () => {
  const root = (state: Partial<NetworkPresetServicesState>): object => ({
    [NETWORK_PRESET_SERVICES_FEATURE_KEY]: { ...initialNetworkPresetServicesState, ...state },
  });
  const withState = (
    state: NetworkPresetState,
    rolloutState: NetworkPresetDetail['rolloutState'] = 'idle',
  ): NetworkPresetDetail => ({
    ...PRESET_DETAIL,
    rolloutState,
    assignments: [{ ...PRESET_DETAIL.assignments[0], state }],
  });

  it('offer services without the preset', () => {
    const services = [
      { itemId: 'has', presetIds: ['p'] },
      { itemId: 'free', presetIds: [] },
    ] as unknown as NetworkPresetService[];

    expect(selectNetworkAssignableServices(root({ presetId: 'p', services }))).toEqual([services[1]]);
  });

  it('let admins choose the customer of a provided preset', () => {
    const provided = { ...PRESET_DETAIL, userId: null };

    expect(selectNetworkChoosesCustomer(root({ preset: provided, adminMode: true }))).toBe(true);
    expect(selectNetworkChoosesCustomer(root({ preset: provided }))).toBe(false);
    expect(selectNetworkChoosesCustomer(root({ preset: { ...provided, userId: 'u' }, adminMode: true }))).toBe(false);
    expect(selectNetworkChoosesCustomer(root({ adminMode: true }))).toBe(false);
  });

  it('offer to go on after a failure', () => {
    expect(selectNetworkCanResumeRollout(root({}))).toBe(false);
    expect(selectNetworkCanResumeRollout(root({ preset: withState('sync') }))).toBe(false);
    expect(selectNetworkCanResumeRollout(root({ preset: withState('failed') }))).toBe(true);
    expect(selectNetworkCanResumeRollout(root({ preset: withState('sync', 'halted') }))).toBe(true);
  });

  it('follow the rollout while the dialog is open', () => {
    const waiting = { isOpen: true, preset: withState('pending', 'running') };
    const halted = { isOpen: true, preset: withState('pending', 'halted') };

    expect(selectNetworkFollowsRollout(root(waiting))).toBe(true);
    expect(selectNetworkFollowsRollout(root({ ...waiting, isOpen: false }))).toBe(false);
    expect(selectNetworkFollowsRollout(root({ ...waiting, busy: true }))).toBe(false);
    expect(selectNetworkFollowsRollout(root(halted))).toBe(false);
    expect(selectNetworkFollowsRollout(root({ ...halted, adminMode: true }))).toBe(true);
    expect(selectNetworkFollowsRollout(root({ isOpen: true, preset: withState('sync') }))).toBe(false);
  });
});
