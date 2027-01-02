import { IDLE_LOOKUP, INITIAL_INTERCONNECT_LOOKUPS } from '../../constants/interconnect-lookups.constants';
import { LIST } from '../../testing/interconnect.testing';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectLookupFailure,
  loadInterconnectLookupSuccess,
  loadInterconnectOwnerSuccess,
} from './interconnect-lookups.actions';
import { interconnectLookupsReducer } from './interconnect-lookups.reducer';

describe('interconnectLookupsReducer', () => {
  const loading = interconnectLookupsReducer(
    INITIAL_INTERCONNECT_LOOKUPS,
    loadInterconnectLookup({ request: { kind: 'networks' } }),
  );

  it('keeps one answer per kind', () => {
    expect(loading.lookups.networks).toEqual({ data: null, loading: true, error: null });
    expect(loading.lookups.services).toBe(IDLE_LOOKUP);

    const loaded = interconnectLookupsReducer(
      loading,
      loadInterconnectLookupSuccess({ lookup: 'networks', data: LIST }),
    );

    expect(loaded.lookups.networks).toEqual({ data: LIST, loading: false, error: null });
    expect(interconnectLookupsReducer(loaded, clearInterconnectLookup({ lookup: 'networks' })).lookups.networks).toBe(
      IDLE_LOOKUP,
    );
  });

  it('keeps the error of a request', () => {
    const failed = interconnectLookupsReducer(
      loading,
      loadInterconnectLookupFailure({ lookup: 'networks', error: 'Not now' }),
    );

    expect(failed.lookups.networks).toEqual({ data: null, loading: false, error: 'Not now' });
  });

  it('collects the owners', () => {
    const first = interconnectLookupsReducer(
      INITIAL_INTERCONNECT_LOOKUPS,
      loadInterconnectOwnerSuccess({ userId: 'u-1', email: 'a@example.com' }),
    );
    const second = interconnectLookupsReducer(
      first,
      loadInterconnectOwnerSuccess({ userId: 'u-2', email: 'b@example.com' }),
    );

    expect(second.ownerEmails).toEqual({ 'u-1': 'a@example.com', 'u-2': 'b@example.com' });
  });
});
