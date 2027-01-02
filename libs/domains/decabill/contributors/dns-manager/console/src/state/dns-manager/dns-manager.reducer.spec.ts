import type { DnsRequest } from '../../types/dns-requests.types';

import { change, changeFailure, changeSuccess, closeView, load, loadFailure, loadSuccess } from './dns-manager.actions';
import { dnsManagerReducer, initialDnsManagerState } from './dns-manager.reducer';

const request: DnsRequest = { kind: 'zones' };
const loaded = dnsManagerReducer(initialDnsManagerState, loadSuccess({ request, value: [] }));

describe('dnsManagerReducer', () => {
  it('keeps the old value while it is loaded again, unless it belongs to something else', () => {
    expect(dnsManagerReducer(loaded, load({ request })).values.zones).toEqual({
      value: [],
      loading: true,
      error: null,
    });
    expect(dnsManagerReducer(loaded, load({ request, reset: true })).values.zones?.value).toBeNull();
  });

  it('keeps the old value when loading fails', () => {
    expect(dnsManagerReducer(loaded, loadFailure({ request, error: 'Down' })).values.zones).toEqual({
      value: [],
      loading: false,
      error: 'Down',
    });
  });

  it('knows which area waits for the server', () => {
    const verify = { kind: 'verifyDomain', domainId: 'z', adminMode: false } as const;
    const busy = dnsManagerReducer(initialDnsManagerState, change({ change: verify }));

    expect(busy.busy).toEqual(['domains']);
    expect(dnsManagerReducer(busy, changeSuccess({ change: verify, result: undefined })).busy).toEqual([]);
    expect(
      dnsManagerReducer(busy, changeFailure({ failure: { kind: 'verifyDomain', message: 'No', link: null } })).busy,
    ).toEqual([]);
  });

  it('forgets only what belongs to the view that closes', () => {
    const both = dnsManagerReducer(loaded, loadSuccess({ request: { kind: 'accounts' }, value: [] }));
    const suggestion = {
      kind: 'suggestSubdomain',
      service: { subscriptionId: 's', itemId: 'i' },
      zoneId: 'z',
    } as const;
    const closed = dnsManagerReducer(
      dnsManagerReducer(both, change({ change: suggestion })),
      closeView({ view: 'service' }),
    );

    expect(closed.busy).toEqual([]);
    expect(Object.keys(closed.values)).toEqual(['accounts']);
  });
});
