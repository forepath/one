import { createReducer, on } from '@ngrx/store';

import { DOMAIN_CHANGE_AREAS, DOMAIN_VIEWS } from '../../constants/domain-requests.constants';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import type { DomainChangeArea, DomainValueName, DomainValues } from '../../types/domain-requests.types';
import { isDomainUpdate } from '../../utils/domain-changes.utils';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './domain-manager.actions';

export interface DomainLoaded<T> {
  value: T | null;
  loading: boolean;
  error: string | null;
}

export interface DomainManagerState {
  values: { [Name in DomainValueName]?: DomainLoaded<DomainValues[Name]> };
  /** Areas with a change that the server has not answered yet. */
  busy: readonly DomainChangeArea[];
}

export const initialDomainManagerState: DomainManagerState = { values: {}, busy: [] };

const NOT_LOADED: DomainLoaded<never> = { value: null, loading: false, error: null };

function withValue(
  state: DomainManagerState,
  name: DomainValueName,
  next: Partial<DomainLoaded<DomainValues[DomainValueName]>>,
): DomainManagerState {
  return { ...state, values: { ...state.values, [name]: { ...NOT_LOADED, ...state.values[name], ...next } } };
}

const without = (busy: readonly DomainChangeArea[], areas: readonly DomainChangeArea[]): DomainChangeArea[] =>
  busy.filter((area) => !areas.includes(area));

/** Takes a changed domain, unless another one is open by now. */
function withDomain(state: DomainManagerState, domain: RegisteredDomain): DomainManagerState {
  return state.values.domain?.value?.id === domain.id ? withValue(state, 'domain', { value: domain }) : state;
}

export const domainManagerReducer = createReducer(
  initialDomainManagerState,
  on(load, (state, { request, reset, silent }) =>
    withValue(state, request.kind, {
      ...(silent ? {} : { loading: true, error: null }),
      ...(reset ? { value: null } : {}),
    }),
  ),
  on(loadSuccess, (state, { request, value }) =>
    withValue(state, request.kind, { value, loading: false, error: null }),
  ),
  on(loadFailure, (state, { request, error, silent }) =>
    silent ? state : withValue(state, request.kind, { loading: false, error }),
  ),
  on(change, (state, { change: { kind } }) => {
    const area = DOMAIN_CHANGE_AREAS[kind];

    return { ...state, busy: [...without(state.busy, [area]), area] };
  }),
  on(changeSuccess, (state, { change: { kind }, result }) => {
    const next = { ...state, busy: without(state.busy, [DOMAIN_CHANGE_AREAS[kind]]) };

    return isDomainUpdate(kind) ? withDomain(next, result as RegisteredDomain) : next;
  }),
  on(changeFailure, (state, { failure: { kind } }) => {
    const next = { ...state, busy: without(state.busy, [DOMAIN_CHANGE_AREAS[kind]]) };
    const domain = state.values.domain?.value;

    // A copy, so that switches show what the server has and not what was tried.
    return domain && isDomainUpdate(kind) ? withDomain(next, { ...domain }) : next;
  }),
  on(closeView, (state, { view }) => {
    const { values, areas } = DOMAIN_VIEWS[view];

    return {
      values: Object.fromEntries(
        Object.entries(state.values).filter(([name]) => !values.includes(name as DomainValueName)),
      ),
      busy: without(state.busy, areas),
    };
  }),
);
