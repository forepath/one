import { createReducer, on } from '@ngrx/store';

import { IDLE_LOOKUP, INITIAL_INTERCONNECT_LOOKUPS } from '../../constants/interconnect-lookups.constants';
import type {
  InterconnectLookup,
  InterconnectLookupKind,
  InterconnectLookupResult,
  InterconnectLookupsState,
} from '../../types/interconnect-lookups.types';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectLookupFailure,
  loadInterconnectLookupSuccess,
  loadInterconnectOwnerSuccess,
} from './interconnect-lookups.actions';

function withLookup(
  state: InterconnectLookupsState,
  kind: InterconnectLookupKind,
  lookup: InterconnectLookup<InterconnectLookupResult>,
): InterconnectLookupsState {
  return { ...state, lookups: { ...state.lookups, [kind]: lookup } };
}

export const interconnectLookupsReducer = createReducer(
  INITIAL_INTERCONNECT_LOOKUPS,
  on(loadInterconnectLookup, (state, { request }) =>
    withLookup(state, request.kind, { ...IDLE_LOOKUP, loading: true }),
  ),
  on(loadInterconnectLookupSuccess, (state, { lookup, data }) => withLookup(state, lookup, { ...IDLE_LOOKUP, data })),
  on(loadInterconnectLookupFailure, (state, { lookup, error }) => withLookup(state, lookup, { ...IDLE_LOOKUP, error })),
  on(clearInterconnectLookup, (state, { lookup }) => withLookup(state, lookup, IDLE_LOOKUP)),
  on(loadInterconnectOwnerSuccess, (state, { userId, email }) => ({
    ...state,
    ownerEmails: { ...state.ownerEmails, [userId]: email },
  })),
);
