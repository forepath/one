import { of, Subject, throwError } from 'rxjs';

import { NETWORK_IPS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { NetworkIpsService } from '../../services/network-ips.service';
import { createEffectBench, type EffectBench } from '../../testing/network-effects.testing';
import { IPS_STATE } from '../../testing/network-presets.testing';
import type { NetworkIpsChange } from '../../types/network-state.types';
import { loadNetworkOverview } from '../network-manager/network-manager.actions';

import {
  changeNetworkIps,
  changeNetworkIpsFailure,
  changeNetworkIpsSuccess,
  clearNetworkIps,
  enterNetworkIps,
  loadNetworkIps,
  loadNetworkIpsFailure,
  loadNetworkIpsSuccess,
} from './network-ips.actions';
import {
  changeNetworkIps$,
  loadNetworkIps$,
  loadNetworkIpsOnEnter$,
  pollNetworkIps$,
  reloadNetworkIpsAfterChange$,
} from './network-ips.effects';
import { initialNetworkIpsState } from './network-ips.reducer';

const REF = { subscriptionId: 'sub', itemId: 'item', adminMode: false };

describe('network IPS effects', () => {
  const unreachable = throwError(() => ({ error: { message: 'unreachable' } }));
  const state = { ...initialNetworkIpsState, ref: REF, ips: IPS_STATE };
  let service: Record<
    'getState' | 'enable' | 'disable' | 'saveSettings' | 'blockAddress' | 'unblockAddress',
    jest.Mock
  >;
  let bench: EffectBench;

  beforeEach(() => {
    service = {
      getState: jest.fn(() => of(IPS_STATE)),
      enable: jest.fn(() => of(IPS_STATE)),
      disable: jest.fn(() => of(IPS_STATE)),
      saveSettings: jest.fn(() => of({ status: 'applied' })),
      blockAddress: jest.fn(() => of({})),
      unblockAddress: jest.fn(() => of({})),
    };
    bench = createEffectBench(NETWORK_IPS_FEATURE_KEY, state, [{ provide: NetworkIpsService, useValue: service }]);
  });

  afterEach(() => jest.useRealTimers());

  it('reads the state of the service', () => {
    expect(bench.run(loadNetworkIpsOnEnter$, enterNetworkIps({ ref: REF }))).toEqual([loadNetworkIps()]);
    expect(bench.run(loadNetworkIps$, loadNetworkIps())).toEqual([loadNetworkIpsSuccess({ ips: IPS_STATE })]);
    expect(service.getState).toHaveBeenCalledWith(REF);

    service.getState.mockReturnValue(unreachable);
    expect(bench.run(loadNetworkIps$, loadNetworkIps())).toEqual([loadNetworkIpsFailure({ error: 'unreachable' })]);
  });

  it('reads the list of the tab again when the status has changed', () => {
    bench.setState({ ...state, ips: { ...IPS_STATE, status: 'installing' } });

    expect(bench.run(loadNetworkIps$, loadNetworkIps())).toEqual([
      loadNetworkIpsSuccess({ ips: IPS_STATE }),
      loadNetworkOverview({}),
    ]);
  });

  it('asks for the state again only while it is being set up', () => {
    jest.useFakeTimers();
    bench.setState({ ...state, ips: { ...IPS_STATE, status: 'installing' } });

    const emitted = bench.run(pollNetworkIps$, enterNetworkIps({ ref: REF }));

    jest.advanceTimersByTime(5_000);
    expect(emitted).toEqual([loadNetworkIps()]);

    bench.setState(state);
    jest.advanceTimersByTime(20_000);
    expect(emitted).toHaveLength(1);

    bench.setState({ ...state, ips: { ...IPS_STATE, status: 'removing' } });
    bench.send(clearNetworkIps());
    jest.advanceTimersByTime(20_000);
    expect(emitted).toHaveLength(1);
  });

  it.each<[NetworkIpsChange, keyof typeof service, unknown[]]>([
    [{ type: 'enable', mode: 'detect' }, 'enable', ['detect']],
    [{ type: 'disable' }, 'disable', []],
    [{ type: 'saveSettings', settings: { allowlist: [] } }, 'saveSettings', [{ allowlist: [] }]],
    [{ type: 'block', address: '192.0.2.1' }, 'blockAddress', ['192.0.2.1']],
    [{ type: 'unblock', address: '192.0.2.1' }, 'unblockAddress', ['192.0.2.1']],
  ])('sends %o', (change, method, args) => {
    expect(bench.run(changeNetworkIps$, changeNetworkIps({ change }))).toEqual([
      changeNetworkIpsSuccess({ outcome: { type: change.type, isConfirmed: true } }),
    ]);
    expect(service[method]).toHaveBeenCalledWith(REF, ...args);
  });

  it('tells when the server still has to confirm settings, and reports refused changes', () => {
    const change: NetworkIpsChange = { type: 'saveSettings', settings: {} };

    service.saveSettings.mockReturnValueOnce(of({ status: 'pending' }));
    expect(bench.run(changeNetworkIps$, changeNetworkIps({ change }))).toEqual([
      changeNetworkIpsSuccess({ outcome: { type: 'saveSettings', isConfirmed: false } }),
    ]);

    service.saveSettings.mockReturnValueOnce(unreachable);
    expect(bench.run(changeNetworkIps$, changeNetworkIps({ change }))).toEqual([
      changeNetworkIpsFailure({ error: 'unreachable' }),
    ]);
  });

  it('forgets the answer once the service is left', () => {
    const answer = new Subject<unknown>();

    service.disable.mockReturnValue(answer);

    const emitted = bench.run(changeNetworkIps$, changeNetworkIps({ change: { type: 'disable' } }));

    bench.send(clearNetworkIps());
    answer.next(IPS_STATE);
    expect(emitted).toEqual([]);
  });

  it('reads everything again after a change', () => {
    const outcome = { type: 'disable', isConfirmed: true } as const;

    expect(bench.run(reloadNetworkIpsAfterChange$, changeNetworkIpsSuccess({ outcome }))).toEqual([
      loadNetworkIps(),
      loadNetworkOverview({}),
    ]);
  });
});
