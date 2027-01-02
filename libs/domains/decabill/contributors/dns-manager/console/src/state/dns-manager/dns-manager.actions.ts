import { createAction, props } from '@ngrx/store';

import type {
  DnsChange,
  DnsChangeFailure,
  DnsChangeResults,
  DnsRequest,
  DnsValues,
  DnsView,
} from '../../types/dns-requests.types';

/** `reset`: the old value is something else and must not stay on the screen. */
export const load = createAction('[DNS Manager] Load', props<{ request: DnsRequest; reset?: boolean }>());
export const loadSuccess = createAction(
  '[DNS Manager] Load Success',
  props<{ request: DnsRequest; value: DnsValues[keyof DnsValues] }>(),
);
export const loadFailure = createAction('[DNS Manager] Load Failure', props<{ request: DnsRequest; error: string }>());

export const change = createAction('[DNS Manager] Change', props<{ change: DnsChange }>());
export const changeSuccess = createAction(
  '[DNS Manager] Change Success',
  props<{ change: DnsChange; result: DnsChangeResults[keyof DnsChangeResults] }>(),
);
export const changeFailure = createAction('[DNS Manager] Change Failure', props<{ failure: DnsChangeFailure }>());

/** Ends the requests of a page, tab or table and forgets its values. */
export const closeView = createAction('[DNS Manager] Close View', props<{ view: DnsView }>());
