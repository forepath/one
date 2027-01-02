import { NETWORK_SERVICE_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { SERVICE_PRESET } from '../../testing/network-presets.testing';
import type {
  NetworkAvailablePreset,
  NetworkPresetKind,
  NetworkServicePreset,
} from '../../types/network-presets.types';

import { initialNetworkServicePresetsState } from './network-service-presets.reducer';
import {
  selectNetworkAssignedPresets,
  selectNetworkAvailablePresets,
  selectNetworkCanAddPreset,
  selectNetworkPresetPending,
} from './network-service-presets.selectors';

describe('network service preset selectors', () => {
  const ipsPreset: NetworkServicePreset = { ...SERVICE_PRESET, kind: 'ips' };
  const available = (['firewall', 'ips'] as const).map((kind) => ({ id: kind, kind }) as NetworkAvailablePreset);
  const root = (kind: NetworkPresetKind, assigned: NetworkServicePreset[], choice = available): object => ({
    [NETWORK_SERVICE_PRESETS_FEATURE_KEY]: {
      ...initialNetworkServicePresetsState,
      kind,
      data: { assigned, available: choice },
    },
  });

  it('show the presets of the open kind', () => {
    const state = root('ips', [SERVICE_PRESET, ipsPreset]);

    expect(selectNetworkAssignedPresets(state)).toEqual([ipsPreset]);
    expect(selectNetworkAvailablePresets(state)).toEqual([available[1]]);
  });

  it('allow several firewall presets, but one for IDS / IPS', () => {
    expect(selectNetworkCanAddPreset(root('firewall', [SERVICE_PRESET]))).toBe(true);
    expect(selectNetworkCanAddPreset(root('ips', [ipsPreset]))).toBe(false);
    expect(selectNetworkCanAddPreset(root('ips', []))).toBe(true);
    expect(selectNetworkCanAddPreset(root('ips', [], []))).toBe(false);
  });

  it('tell that a preset waits for the server', () => {
    const pending: NetworkServicePreset = { ...SERVICE_PRESET, state: 'pending' };

    expect(selectNetworkPresetPending(root('firewall', [pending]))).toBe(true);
    expect(selectNetworkPresetPending(root('ips', [pending]))).toBe(false);
  });
});
