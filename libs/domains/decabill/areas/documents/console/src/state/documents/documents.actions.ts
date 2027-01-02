import type {
  CustomerDocumentDetail,
  CustomerDocumentListParams,
  PaginatedCustomerDocuments,
} from '@decabill/documents-api';
import { createAction, props } from '@ngrx/store';

/** Documents the customer still has to sign (`to sign` list). */
export const loadDocumentsToSign = createAction(
  '[Documents] Load To Sign',
  (options: { quiet?: boolean } = {}) => options,
);

export const loadDocumentsToSignSuccess = createAction(
  '[Documents] Load To Sign Success',
  props<{ page: PaginatedCustomerDocuments }>(),
);

export const loadDocumentsToSignFailure = createAction('[Documents] Load To Sign Failure', props<{ error: string }>());

/** All documents of the customer (history, server paged). */
export const loadDocuments = createAction(
  '[Documents] Load',
  props<{ params: CustomerDocumentListParams; quiet?: boolean }>(),
);

export const loadDocumentsSuccess = createAction(
  '[Documents] Load Success',
  props<{ page: PaginatedCustomerDocuments }>(),
);

export const loadDocumentsFailure = createAction('[Documents] Load Failure', props<{ error: string }>());

export const loadDocumentDetail = createAction('[Documents] Load Detail', props<{ id: string }>());

export const loadDocumentDetailSuccess = createAction(
  '[Documents] Load Detail Success',
  props<{ document: CustomerDocumentDetail }>(),
);

export const loadDocumentDetailFailure = createAction('[Documents] Load Detail Failure', props<{ error: string }>());

export const clearDocumentDetail = createAction('[Documents] Clear Detail');
