import { DOMAIN } from '../../testing/domain-manager.testing';
import type { DomainRequest } from '../../types/domain-requests.types';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './domain-manager.actions';
import { domainManagerReducer, initialDomainManagerState } from './domain-manager.reducer';

const request: DomainRequest = { kind: 'domain', target: { kind: 'domain', id: 'd1' }, adminMode: false };
const lock = { kind: 'setSwitch', setting: 'lock', enabled: false, domainId: 'd1', adminMode: false } as const;
const loaded = domainManagerReducer(initialDomainManagerState, loadSuccess({ request, value: DOMAIN }));

describe('domainManagerReducer', () => {
  it('keeps the old value while it is loaded again, unless it belongs to something else', () => {
    expect(domainManagerReducer(loaded, load({ request })).values.domain).toEqual({
      value: DOMAIN,
      loading: true,
      error: null,
    });
    expect(domainManagerReducer(loaded, load({ request, reset: true })).values.domain?.value).toBeNull();
  });

  it('shows a failure, but nothing of a silent request', () => {
    const failed = domainManagerReducer(loaded, loadFailure({ request, error: 'Down' }));

    expect(failed.values.domain).toEqual({ value: DOMAIN, loading: false, error: 'Down' });
    expect(domainManagerReducer(failed, load({ request, silent: true })).values.domain?.loading).toBe(false);
    expect(domainManagerReducer(loaded, loadFailure({ request, error: 'Down', silent: true }))).toBe(loaded);
    expect(domainManagerReducer(failed, loadSuccess({ request, value: DOMAIN })).values.domain?.error).toBeNull();
  });

  it('takes the changed domain, unless another one is open by now', () => {
    const busy = domainManagerReducer(loaded, change({ change: lock }));
    const result = { ...DOMAIN, transferLock: false };

    expect(busy.busy).toEqual(['domain']);

    const changed = domainManagerReducer(busy, changeSuccess({ change: lock, result }));

    expect([changed.busy, changed.values.domain?.value]).toEqual([[], result]);
    expect(
      domainManagerReducer(busy, changeSuccess({ change: lock, result: { ...result, id: 'd2' } })).values.domain?.value,
    ).toBe(DOMAIN);
  });

  it('renews the domain after a refused change, so that switches jump back', () => {
    const failure = { kind: 'setSwitch', message: 'No', challenge: null } as const;
    const { busy, values } = domainManagerReducer(
      domainManagerReducer(loaded, change({ change: lock })),
      changeFailure({ failure }),
    );

    expect(busy).toEqual([]);
    expect(values.domain?.value).toEqual(DOMAIN);
    expect(values.domain?.value).not.toBe(DOMAIN);
  });

  it('never keeps a transfer code', () => {
    const reveal = { kind: 'revealAuthCode', domainId: 'd1', proof: {} } as const;
    const state = domainManagerReducer(loaded, changeSuccess({ change: reveal, result: { authCode: 'secret' } }));

    expect(JSON.stringify(state)).not.toContain('secret');
  });

  it('forgets only what belongs to the view that closes', () => {
    const both = domainManagerReducer(loaded, loadSuccess({ request: { kind: 'plans' }, value: [] }));
    const closed = domainManagerReducer(
      domainManagerReducer(both, change({ change: lock })),
      closeView({ view: 'domain' }),
    );

    expect(closed.busy).toEqual([]);
    expect(Object.keys(closed.values)).toEqual(['plans']);
  });
});
