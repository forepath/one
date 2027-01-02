import type {
  AdminDocumentDeliveryChannel,
  AdminDocumentDetail,
  AdminDocumentLinkInput,
  AdminDocumentListItem,
  DocumentStatus,
  CreateAdminDocumentDto,
  ReplaceAdminDocumentPartyDto,
  UpdateAdminDocumentDto,
} from '@decabill/documents-api';
import { createAction, props } from '@ngrx/store';

import type { DocumentSpoolJob } from '../../types/document-spool-jobs.types';

/** What changed a document (the detail page shows feedback per action). */
export type AdminDocumentAction =
  | 'update'
  | 'send'
  | 'void'
  | 'replace'
  | 'resend'
  | 'addLink'
  | 'removeLink'
  | 'deliver';

export const loadAdminDocuments = createAction(
  '[AdminDocuments] Load Documents',
  props<{ search?: string; page?: number; pageSize?: number; status?: DocumentStatus | null; quiet?: boolean }>(),
);
export const loadAdminDocumentsSuccess = createAction(
  '[AdminDocuments] Load Documents Success',
  props<{ items: AdminDocumentListItem[]; total: number }>(),
);
export const loadAdminDocumentsFailure = createAction(
  '[AdminDocuments] Load Documents Failure',
  props<{ error: string }>(),
);

export const loadAdminDocument = createAction(
  '[AdminDocuments] Load Document',
  props<{ id: string; quiet?: boolean }>(),
);
export const loadAdminDocumentSuccess = createAction(
  '[AdminDocuments] Load Document Success',
  props<{ document: AdminDocumentDetail }>(),
);
export const loadAdminDocumentFailure = createAction(
  '[AdminDocuments] Load Document Failure',
  props<{ error: string }>(),
);

export const createAdminDocument = createAction(
  '[AdminDocuments] Create Document',
  props<{ dto: CreateAdminDocumentDto }>(),
);
export const createAdminDocumentSuccess = createAction(
  '[AdminDocuments] Create Document Success',
  props<{ document: AdminDocumentDetail }>(),
);
export const createAdminDocumentFailure = createAction(
  '[AdminDocuments] Create Document Failure',
  props<{ error: string }>(),
);

export const updateAdminDocument = createAction(
  '[AdminDocuments] Update Document',
  props<{ id: string; dto: UpdateAdminDocumentDto; version: string }>(),
);
export const sendAdminDocument = createAction('[AdminDocuments] Send Document', props<{ id: string }>());
export const voidAdminDocument = createAction(
  '[AdminDocuments] Void Document',
  props<{ id: string; reason: string }>(),
);
export const replaceAdminDocumentParty = createAction(
  '[AdminDocuments] Replace Party',
  props<{ id: string; partyId: string; dto: ReplaceAdminDocumentPartyDto }>(),
);
export const resendAdminDocumentInvitation = createAction(
  '[AdminDocuments] Resend Invitation',
  props<{ id: string; partyId: string }>(),
);
export const addAdminDocumentLink = createAction(
  '[AdminDocuments] Add Link',
  props<{ id: string; link: AdminDocumentLinkInput }>(),
);
export const removeAdminDocumentLink = createAction(
  '[AdminDocuments] Remove Link',
  props<{ id: string; linkId: string }>(),
);
/** Sends the final PDF of a completed document (spooled); the success carries the job and the reloaded document. */
export const deliverAdminDocument = createAction(
  '[AdminDocuments] Deliver Document',
  props<{ id: string; channel: AdminDocumentDeliveryChannel }>(),
);
export const deliverAdminDocumentSuccess = createAction(
  '[AdminDocuments] Deliver Document Success',
  props<{ job: DocumentSpoolJob; document: AdminDocumentDetail }>(),
);

/** Any successful change of one document (save, send, void, parties, links). */
export const adminDocumentChanged = createAction(
  '[AdminDocuments] Document Changed',
  props<{ document: AdminDocumentDetail; action: AdminDocumentAction }>(),
);
export const adminDocumentActionFailure = createAction(
  '[AdminDocuments] Document Action Failure',
  props<{ error: string; action: AdminDocumentAction | 'delete'; conflict?: AdminDocumentDetail | null }>(),
);

export const deleteAdminDocument = createAction('[AdminDocuments] Delete Document', props<{ id: string }>());
export const deleteAdminDocumentSuccess = createAction(
  '[AdminDocuments] Delete Document Success',
  props<{ id: string }>(),
);

export const clearAdminDocumentFeedback = createAction('[AdminDocuments] Clear Feedback');
