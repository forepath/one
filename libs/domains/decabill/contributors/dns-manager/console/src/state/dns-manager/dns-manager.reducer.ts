import { createReducer, on } from '@ngrx/store';

import { DNS_CHANGE_AREAS, DNS_VIEWS } from '../../constants/dns-manager.constants';
import type { DnsChangeArea, DnsValueName, DnsValues } from '../../types/dns-requests.types';

import { change, changeFailure, changeSuccess, closeView, load, loadFailure, loadSuccess } from './dns-manager.actions';

export interface DnsLoaded<T> {
  value: T | null;
  loading: boolean;
  error: string | null;
}

export interface DnsManagerState {
  values: { [Name in DnsValueName]?: DnsLoaded<DnsValues[Name]> };
  /** Areas with a change that the server has not answered yet. */
  busy: readonly DnsChangeArea[];
}

export const initialDnsManagerState: DnsManagerState = { values: {}, busy: [] };

const NOT_LOADED: DnsLoaded<never> = { value: null, loading: false, error: null };

function withValue(
  state: DnsManagerState,
  name: DnsValueName,
  next: Partial<DnsLoaded<DnsValues[DnsValueName]>>,
): DnsManagerState {
  return { ...state, values: { ...state.values, [name]: { ...NOT_LOADED, ...state.values[name], ...next } } };
}

const without = (busy: readonly DnsChangeArea[], areas: readonly DnsChangeArea[]): DnsChangeArea[] =>
  busy.filter((area) => !areas.includes(area));

export const dnsManagerReducer = createReducer(
  initialDnsManagerState,
  on(load, (state, { request, reset }) =>
    withValue(state, request.kind, { loading: true, error: null, ...(reset ? { value: null } : {}) }),
  ),
  on(loadSuccess, (state, { request, value }) => withValue(state, request.kind, { value, loading: false })),
  on(loadFailure, (state, { request, error }) => withValue(state, request.kind, { loading: false, error })),
  on(change, (state, { change: { kind } }) => {
    const area = DNS_CHANGE_AREAS[kind];

    return { ...state, busy: [...without(state.busy, [area]), area] };
  }),
  on(changeSuccess, (state, { change: { kind } }) => ({
    ...state,
    busy: without(state.busy, [DNS_CHANGE_AREAS[kind]]),
  })),
  on(changeFailure, (state, { failure: { kind } }) => ({
    ...state,
    busy: without(state.busy, [DNS_CHANGE_AREAS[kind]]),
  })),
  on(closeView, (state, { view }) => {
    const { values, areas } = DNS_VIEWS[view];

    return {
      values: Object.fromEntries(
        Object.entries(state.values).filter(([name]) => !values.includes(name as DnsValueName)),
      ),
      busy: without(state.busy, areas),
    };
  }),
);
