import { IPS_STATE } from '../../testing/network-presets.testing';

import {
  changeNetworkIps,
  changeNetworkIpsFailure,
  changeNetworkIpsSuccess,
  clearNetworkIps,
  dismissNetworkIpsOutcome,
  enterNetworkIps,
  loadNetworkIpsFailure,
  loadNetworkIpsSuccess,
} from './network-ips.actions';
import { initialNetworkIpsState, networkIpsReducer } from './network-ips.reducer';

describe('networkIpsReducer', () => {
  const ref = { subscriptionId: 'sub', itemId: 'item', adminMode: false };
  const loaded = { ...initialNetworkIpsState, ref, ips: IPS_STATE };

  it('starts anew for every service', () => {
    expect(networkIpsReducer(loaded, enterNetworkIps({ ref }))).toEqual({ ...initialNetworkIpsState, ref });
    expect(networkIpsReducer(loaded, clearNetworkIps())).toEqual(initialNetworkIpsState);
  });

  it('keeps what is shown when reading fails', () => {
    const failed = networkIpsReducer(loaded, loadNetworkIpsFailure({ error: 'x' }));

    expect(failed).toMatchObject({ ips: IPS_STATE, error: 'x' });
    expect(networkIpsReducer(failed, loadNetworkIpsSuccess({ ips: IPS_STATE })).error).toBeNull();
  });

  it('follows a change to its end', () => {
    const outcome = { type: 'disable', isConfirmed: true } as const;
    const busy = networkIpsReducer(
      { ...loaded, actionError: 'old' },
      changeNetworkIps({ change: { type: 'disable' } }),
    );
    const done = networkIpsReducer(busy, changeNetworkIpsSuccess({ outcome }));
    const failed = networkIpsReducer(busy, changeNetworkIpsFailure({ error: 'refused' }));

    expect(busy).toMatchObject({ busy: true, actionError: null });
    expect(done).toMatchObject({ busy: false, outcome });
    expect(failed).toMatchObject({ busy: false, actionError: 'refused', outcome: null });
    expect(networkIpsReducer(failed, dismissNetworkIpsOutcome()).actionError).toBeNull();
    expect(networkIpsReducer(done, dismissNetworkIpsOutcome()).outcome).toBeNull();
  });
});
