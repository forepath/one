import { createAction, props } from '@ngrx/store';

import type {
  DomainChange,
  DomainChangeFailure,
  DomainChangeResults,
  DomainLoadOptions,
  DomainRequest,
  DomainValues,
  DomainView,
} from '../../types/domain-requests.types';

export const load = createAction('[Domain Manager] Load', props<{ request: DomainRequest } & DomainLoadOptions>());
export const loadSuccess = createAction(
  '[Domain Manager] Load Success',
  props<{ request: DomainRequest; value: DomainValues[keyof DomainValues] }>(),
);
export const loadFailure = createAction(
  '[Domain Manager] Load Failure',
  props<{ request: DomainRequest; error: string; silent?: boolean }>(),
);

export const change = createAction('[Domain Manager] Change', props<{ change: DomainChange }>());
export const changeSuccess = createAction(
  '[Domain Manager] Change Success',
  props<{ change: DomainChange; result: DomainChangeResults[keyof DomainChangeResults] }>(),
);
export const changeFailure = createAction('[Domain Manager] Change Failure', props<{ failure: DomainChangeFailure }>());

/** Ends the requests of a page, tab or dialog and forgets its values. */
export const closeView = createAction('[Domain Manager] Close View', props<{ view: DomainView }>());
