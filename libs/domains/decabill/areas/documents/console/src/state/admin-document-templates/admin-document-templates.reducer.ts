import type {
  DocumentTemplateListItem,
  DocumentTemplateResponse,
  DocumentTemplateVersionResponse,
} from '@decabill/documents-api';
import { createReducer, on } from '@ngrx/store';

import { DOCUMENTS_PAGE_SIZE } from '../../constants/documents.constants';
import { pageWindowOf } from '../../utils/page-window.utils';

import {
  archiveAdminDocumentTemplate,
  archiveAdminDocumentTemplateFailure,
  archiveAdminDocumentTemplateSuccess,
  clearAdminDocumentTemplateSelection,
  createAdminDocumentTemplate,
  createAdminDocumentTemplateFailure,
  createAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplate,
  loadAdminDocumentTemplateFailure,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplatesFailure,
  loadAdminDocumentTemplatesSuccess,
  loadAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplateVersions,
  loadAdminDocumentTemplateVersionsFailure,
  loadAdminDocumentTemplateVersionsSuccess,
  publishAdminDocumentTemplate,
  publishAdminDocumentTemplateFailure,
  publishAdminDocumentTemplateSuccess,
  unarchiveAdminDocumentTemplate,
  updateAdminDocumentTemplate,
  updateAdminDocumentTemplateFailure,
  updateAdminDocumentTemplateSuccess,
} from './admin-document-templates.actions';

export const ADMIN_DOCUMENT_TEMPLATES_STATE = 'adminDocumentTemplates';

export interface AdminDocumentTemplatesState {
  items: DocumentTemplateListItem[];
  /** Replace-page paging: server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  search: string | null;
  includeArchived: boolean;
  /** The template open in the editor (draft + validation). */
  selected: DocumentTemplateResponse | null;
  /** Published versions of `versionsId` (newest first as the server returns them). */
  versions: DocumentTemplateVersionResponse[];
  versionsId: string | null;
  /** Id of the template created last (the list navigates to its editor). */
  lastCreatedId: string | null;
  loading: boolean;
  loadingDetail: boolean;
  loadingVersions: boolean;
  creating: boolean;
  saving: boolean;
  publishing: boolean;
  archiving: boolean;
  error: string | null;
  /** Failure of the last mutation (toast, or inline in the open dialog); `error` is for loads only. */
  mutationError: string | null;
  /** Somebody else was faster: the last save did not happen, and `selected` is their version. */
  isConflict: boolean;
}

export const initialAdminDocumentTemplatesState: AdminDocumentTemplatesState = {
  items: [],
  total: 0,
  page: 1,
  pageSize: DOCUMENTS_PAGE_SIZE,
  search: null,
  includeArchived: false,
  selected: null,
  versions: [],
  versionsId: null,
  lastCreatedId: null,
  loading: false,
  loadingDetail: false,
  loadingVersions: false,
  creating: false,
  saving: false,
  publishing: false,
  archiving: false,
  error: null,
  mutationError: null,
  isConflict: false,
};

/** The list row of a detail response (the list keeps rows light). */
function toListItem(detail: DocumentTemplateResponse): DocumentTemplateListItem {
  const item: Partial<DocumentTemplateResponse> = { ...detail };

  delete item.definition;
  delete item.validationErrors;

  return item as DocumentTemplateListItem;
}

/** Replaces the row of `template` in the list and the selection when it is the open one. */
function upsert(state: AdminDocumentTemplatesState, template: DocumentTemplateResponse): AdminDocumentTemplatesState {
  return {
    ...state,
    items: state.items.map((item) => (item.id === template.id ? toListItem(template) : item)),
    selected: state.selected?.id === template.id ? template : state.selected,
  };
}

export const adminDocumentTemplatesReducer = createReducer(
  initialAdminDocumentTemplatesState,
  on(loadAdminDocumentTemplates, (state, { search, page, pageSize, includeArchived, quiet }) => {
    const window = pageWindowOf(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: !quiet,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
      includeArchived: includeArchived ?? state.includeArchived,
    };
  }),
  on(loadAdminDocumentTemplatesSuccess, (state, { items, total }) => ({
    ...state,
    items,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminDocumentTemplatesFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminDocumentTemplate, (state, { id }) => ({
    ...state,
    loadingDetail: true,
    error: null,
    selected: state.selected?.id === id ? state.selected : null,
  })),
  on(loadAdminDocumentTemplateSuccess, (state, { template }) => ({
    ...state,
    loadingDetail: false,
    selected: template,
  })),
  on(loadAdminDocumentTemplateFailure, (state, { error }) => ({ ...state, loadingDetail: false, error })),
  on(createAdminDocumentTemplate, (state) => ({ ...state, creating: true, mutationError: null, lastCreatedId: null })),
  on(createAdminDocumentTemplateSuccess, (state, { template }) => ({
    ...state,
    creating: false,
    items: [toListItem(template), ...state.items],
    total: state.total + 1,
    selected: template,
    lastCreatedId: template.id,
  })),
  on(createAdminDocumentTemplateFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminDocumentTemplate, (state) => ({ ...state, saving: true, mutationError: null, isConflict: false })),
  on(updateAdminDocumentTemplateSuccess, (state, { template }) => ({ ...upsert(state, template), saving: false })),
  on(updateAdminDocumentTemplateFailure, (state, { error, conflict }) => ({
    ...(conflict ? upsert(state, conflict) : state),
    saving: false,
    mutationError: conflict ? null : error,
    isConflict: conflict !== null,
  })),
  on(publishAdminDocumentTemplate, (state) => ({ ...state, publishing: true, mutationError: null })),
  on(publishAdminDocumentTemplateSuccess, (state, { version, template }) => ({
    ...upsert(state, template),
    publishing: false,
    versions: state.versionsId === template.id ? [version, ...state.versions] : state.versions,
  })),
  on(publishAdminDocumentTemplateFailure, (state, { error }) => ({
    ...state,
    publishing: false,
    mutationError: error,
  })),
  on(archiveAdminDocumentTemplate, unarchiveAdminDocumentTemplate, (state) => ({
    ...state,
    archiving: true,
    mutationError: null,
  })),
  on(archiveAdminDocumentTemplateSuccess, (state, { template }) => ({ ...upsert(state, template), archiving: false })),
  on(archiveAdminDocumentTemplateFailure, (state, { error }) => ({ ...state, archiving: false, mutationError: error })),
  on(loadAdminDocumentTemplateVersions, (state, { id }) => ({
    ...state,
    loadingVersions: true,
    error: null,
    versions: state.versionsId === id ? state.versions : [],
    versionsId: id,
  })),
  on(loadAdminDocumentTemplateVersionsSuccess, (state, { id, versions }) =>
    state.versionsId === id ? { ...state, versions, loadingVersions: false } : state,
  ),
  on(loadAdminDocumentTemplateVersionsFailure, (state, { error }) => ({ ...state, loadingVersions: false, error })),
  on(clearAdminDocumentTemplateSelection, (state) => ({ ...state, selected: null, lastCreatedId: null })),
);
