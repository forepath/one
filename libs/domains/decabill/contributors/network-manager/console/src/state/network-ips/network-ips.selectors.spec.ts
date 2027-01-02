import { NETWORK_IPS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { IPS_STATE } from '../../testing/network-presets.testing';
import type { NetworkIpsState } from '../../types/network-presets.types';

import { initialNetworkIpsState } from './network-ips.reducer';
import { selectNetworkIps, selectNetworkIpsTransitional } from './network-ips.selectors';

describe('network IPS selectors', () => {
  const root = (ips: NetworkIpsState | null): object => ({
    [NETWORK_IPS_FEATURE_KEY]: { ...initialNetworkIpsState, ips },
  });

  it('tell that it is being set up or removed', () => {
    expect(selectNetworkIps(root(IPS_STATE))).toBe(IPS_STATE);
    expect(selectNetworkIpsTransitional(root(null))).toBe(false);
    expect(selectNetworkIpsTransitional(root(IPS_STATE))).toBe(false);
    expect(selectNetworkIpsTransitional(root({ ...IPS_STATE, status: 'installing' }))).toBe(true);
    expect(selectNetworkIpsTransitional(root({ ...IPS_STATE, status: 'removing' }))).toBe(true);
  });
});
