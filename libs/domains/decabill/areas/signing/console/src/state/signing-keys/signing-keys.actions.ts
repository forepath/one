import type { ListSigningKeysParams, PaginatedSigningKeysResponse } from '@decabill/signing-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const SigningKeysActions = createActionGroup({
  source: 'Signing Keys',
  events: {
    'Load Keys': props<{ query: ListSigningKeysParams }>(),
    /** The same keys again, in the background. */
    'Reload Keys': emptyProps(),
    'Load Keys Success': props<{ page: PaginatedSigningKeysResponse }>(),
    'Load Keys Failure': props<{ error: string }>(),
    'Rotate Platform Key': emptyProps(),
    'Rotate Platform Key Success': emptyProps(),
    'Rotate Platform Key Failure': props<{ error: string }>(),
    'Download Root Certificates': emptyProps(),
    'Download Root Certificates Success': props<{ certificates: Blob }>(),
    'Download Root Certificates Failure': props<{ error: string }>(),
  },
});
