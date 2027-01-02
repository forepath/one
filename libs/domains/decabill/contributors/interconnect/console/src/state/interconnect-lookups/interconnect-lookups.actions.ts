import { createAction, props } from '@ngrx/store';

import type {
  InterconnectLookupKind,
  InterconnectLookupRequest,
  InterconnectLookupResult,
} from '../../types/interconnect-lookups.types';

/** A new request of the same kind replaces the one before. */
export const loadInterconnectLookup = createAction(
  '[Interconnect Lookups] Load',
  props<{ request: InterconnectLookupRequest }>(),
);
export const loadInterconnectLookupSuccess = createAction(
  '[Interconnect Lookups] Load Success',
  props<{ lookup: InterconnectLookupKind; data: InterconnectLookupResult }>(),
);
export const loadInterconnectLookupFailure = createAction(
  '[Interconnect Lookups] Load Failure',
  props<{ lookup: InterconnectLookupKind; error: string }>(),
);
/** The dialog is closed: drops the answer, also one that is still on its way. */
export const clearInterconnectLookup = createAction(
  '[Interconnect Lookups] Clear',
  props<{ lookup: InterconnectLookupKind }>(),
);

export const loadInterconnectOwners = createAction(
  '[Interconnect Lookups] Load Owners',
  props<{ userIds: readonly string[] }>(),
);
export const loadInterconnectOwnerSuccess = createAction(
  '[Interconnect Lookups] Load Owner Success',
  props<{ userId: string; email: string }>(),
);
