import type { AdminDocumentDetail, AdminDocumentListItem, DocumentStatus } from '@decabill/documents-api';
import { createReducer, on } from '@ngrx/store';

import { DOCUMENTS_PAGE_SIZE } from '../../constants/documents.constants';
import type { DocumentSpoolJob } from '../../types/document-spool-jobs.types';
import { pageWindowOf } from '../../utils/page-window.utils';

import {
  addAdminDocumentLink,
  adminDocumentActionFailure,
  adminDocumentChanged,
  clearAdminDocumentFeedback,
  createAdminDocument,
  createAdminDocumentFailure,
  createAdminDocumentSuccess,
  deleteAdminDocument,
  deleteAdminDocumentSuccess,
  deliverAdminDocument,
  deliverAdminDocumentSuccess,
  loadAdminDocument,
  loadAdminDocumentFailure,
  loadAdminDocuments,
  loadAdminDocumentsFailure,
  loadAdminDocumentsSuccess,
  loadAdminDocumentSuccess,
  removeAdminDocumentLink,
  replaceAdminDocumentParty,
  resendAdminDocumentInvitation,
  sendAdminDocument,
  updateAdminDocument,
  voidAdminDocument,
  type AdminDocumentAction,
} from './admin-documents.actions';

export const ADMIN_DOCUMENTS_STATE = 'adminDocuments';

export interface AdminDocumentsState {
  items: AdminDocumentListItem[];
  total: number;
  page: number;
  pageSize: number;
  search: string | null;
  status: DocumentStatus | null;
  /** The document open on the detail page. */
  selected: AdminDocumentDetail | null;
  /** Id of the document created last (the create page navigates to it). */
  lastCreatedId: string | null;
  /** Id of the document deleted last (the detail page leaves). */
  deletedId: string | null;
  /** Last successful change (feedback). */
  lastAction: AdminDocumentAction | null;
  /** Spool job of the last delivery. */
  lastDelivery: DocumentSpoolJob | null;
  loading: boolean;
  loadingDetail: boolean;
  creating: boolean;
  saving: boolean;
  /** Send, void, parties, links, delivery, delete in flight. */
  acting: boolean;
  error: string | null;
  /** Failure of the last mutation (toast, or inline in the open dialog); `error` is for loads only. */
  mutationError: string | null;
  /** Somebody else was faster: the last save did not happen, and `selected` is their version. */
  isConflict: boolean;
}

export const initialAdminDocumentsState: AdminDocumentsState = {
  items: [],
  total: 0,
  page: 1,
  pageSize: DOCUMENTS_PAGE_SIZE,
  search: null,
  status: null,
  selected: null,
  lastCreatedId: null,
  deletedId: null,
  lastAction: null,
  lastDelivery: null,
  loading: false,
  loadingDetail: false,
  creating: false,
  saving: false,
  acting: false,
  error: null,
  mutationError: null,
  isConflict: false,
};

function toListItem(document: AdminDocumentDetail): AdminDocumentListItem {
  const {
    id,
    number,
    title,
    language,
    status,
    source,
    templateId,
    templateVersionId,
    customerUserId,
    partyCounts,
    sentAt,
    expiresAt,
    completedAt,
    declinedAt,
    voidedAt,
    expiredAt,
    createdAt,
    updatedAt,
  } = document;

  return {
    id,
    number,
    title,
    language,
    status,
    source,
    templateId,
    templateVersionId,
    customerUserId,
    partyCounts,
    sentAt,
    expiresAt,
    completedAt,
    declinedAt,
    voidedAt,
    expiredAt,
    createdAt,
    updatedAt,
  };
}

function withDocument(state: AdminDocumentsState, document: AdminDocumentDetail): AdminDocumentsState {
  return {
    ...state,
    items: state.items.map((item) => (item.id === document.id ? toListItem(document) : item)),
    selected: state.selected?.id === document.id ? document : state.selected,
  };
}

export const adminDocumentsReducer = createReducer(
  initialAdminDocumentsState,
  on(loadAdminDocuments, (state, { search, page, pageSize, status, quiet }) => {
    const window = pageWindowOf(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: !quiet,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
      status: status === undefined ? state.status : status,
    };
  }),
  on(loadAdminDocumentsSuccess, (state, { items, total }) => ({ ...state, items, total, loading: false })),
  on(loadAdminDocumentsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminDocument, (state, { id, quiet }) => ({
    ...state,
    loadingDetail: !quiet,
    error: null,
    lastAction: null,
    deletedId: null,
    selected: state.selected?.id === id ? state.selected : null,
  })),
  on(loadAdminDocumentSuccess, (state, { document }) => ({ ...state, loadingDetail: false, selected: document })),
  on(loadAdminDocumentFailure, (state, { error }) => ({ ...state, loadingDetail: false, error })),
  on(createAdminDocument, (state) => ({ ...state, creating: true, mutationError: null, lastCreatedId: null })),
  on(createAdminDocumentSuccess, (state, { document }) => ({
    ...state,
    creating: false,
    selected: document,
    lastCreatedId: document.id,
    items: [toListItem(document), ...state.items],
    total: state.total + 1,
  })),
  on(createAdminDocumentFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminDocument, (state) => ({
    ...state,
    saving: true,
    isConflict: false,
    mutationError: null,
    lastAction: null,
  })),
  on(
    sendAdminDocument,
    voidAdminDocument,
    replaceAdminDocumentParty,
    resendAdminDocumentInvitation,
    addAdminDocumentLink,
    removeAdminDocumentLink,
    deliverAdminDocument,
    deleteAdminDocument,
    (state) => ({ ...state, acting: true, mutationError: null, lastAction: null }),
  ),
  on(adminDocumentChanged, (state, { document, action }) => ({
    ...withDocument(state, document),
    saving: false,
    acting: false,
    lastAction: action,
  })),
  on(deliverAdminDocumentSuccess, (state, { job, document }) => ({
    ...withDocument(state, document),
    acting: false,
    lastAction: 'deliver' as const,
    lastDelivery: job,
  })),
  on(adminDocumentActionFailure, (state, { error, conflict }) => ({
    ...(conflict ? withDocument(state, conflict) : state),
    saving: false,
    acting: false,
    mutationError: conflict ? null : error,
    isConflict: !!conflict,
  })),
  on(deleteAdminDocumentSuccess, (state, { id }) => ({
    ...state,
    acting: false,
    deletedId: id,
    items: state.items.filter((item) => item.id !== id),
    total: Math.max(0, state.total - (state.items.some((item) => item.id === id) ? 1 : 0)),
    selected: state.selected?.id === id ? null : state.selected,
  })),
  on(clearAdminDocumentFeedback, (state) => ({
    ...state,
    error: null,
    mutationError: null,
    lastAction: null,
    lastDelivery: null,
  })),
);
