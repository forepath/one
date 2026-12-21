import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type {
  DocumentBuildingBlockListItem,
  DocumentBuildingBlockResponse,
  DocumentBuildingBlockVersionResponse,
} from '../../types/documents.types';

import {
  archiveAdminDocumentBlock,
  archiveAdminDocumentBlockFailure,
  archiveAdminDocumentBlockSuccess,
  clearAdminDocumentBlockSelection,
  createAdminDocumentBlock,
  createAdminDocumentBlockFailure,
  createAdminDocumentBlockSuccess,
  loadAdminDocumentBlock,
  loadAdminDocumentBlockFailure,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlocksFailure,
  loadAdminDocumentBlocksSuccess,
  loadAdminDocumentBlockSuccess,
  loadAdminDocumentBlockVersions,
  loadAdminDocumentBlockVersionsFailure,
  loadAdminDocumentBlockVersionsSuccess,
  publishAdminDocumentBlock,
  publishAdminDocumentBlockFailure,
  publishAdminDocumentBlockSuccess,
  unarchiveAdminDocumentBlock,
  updateAdminDocumentBlock,
  updateAdminDocumentBlockFailure,
  updateAdminDocumentBlockSuccess,
} from './admin-document-blocks.actions';

export interface AdminDocumentBlocksState {
  items: DocumentBuildingBlockListItem[];
  /** Replace-page paging: server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  search: string | null;
  includeArchived: boolean;
  /** The building block open in the editor (draft + validation). */
  selected: DocumentBuildingBlockResponse | null;
  /** Published versions of `versionsId` (newest first as the server returns them). */
  versions: DocumentBuildingBlockVersionResponse[];
  versionsId: string | null;
  /** Id of the building block created last (the list navigates to its editor). */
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
}

export const initialAdminDocumentBlocksState: AdminDocumentBlocksState = {
  items: [],
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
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
};

/** The list row of a detail response (the list keeps rows light). */
function toListItem(detail: DocumentBuildingBlockResponse): DocumentBuildingBlockListItem {
  const item: Partial<DocumentBuildingBlockResponse> = { ...detail };

  delete item.content;
  delete item.validationErrors;
  delete item.publishedContent;

  return item as DocumentBuildingBlockListItem;
}

/** Replaces the row of `block` in the list and the selection when it is the open one. */
function upsert(state: AdminDocumentBlocksState, block: DocumentBuildingBlockResponse): AdminDocumentBlocksState {
  return {
    ...state,
    items: state.items.map((item) => (item.id === block.id ? toListItem(block) : item)),
    selected: state.selected?.id === block.id ? block : state.selected,
  };
}

export const adminDocumentBlocksReducer = createReducer(
  initialAdminDocumentBlocksState,
  on(loadAdminDocumentBlocks, (state, { search, page, pageSize, includeArchived }) => {
    const window = billingPageWindow(page, pageSize ?? state.pageSize);

    return {
      ...state,
      loading: true,
      error: null,
      page: window.page,
      pageSize: window.pageSize,
      search: search?.trim() ? search.trim() : null,
      includeArchived: includeArchived ?? state.includeArchived,
    };
  }),
  on(loadAdminDocumentBlocksSuccess, (state, { items, total }) => ({
    ...state,
    items,
    total,
    loading: false,
    error: null,
  })),
  on(loadAdminDocumentBlocksFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadAdminDocumentBlock, (state, { id }) => ({
    ...state,
    loadingDetail: true,
    error: null,
    selected: state.selected?.id === id ? state.selected : null,
  })),
  on(loadAdminDocumentBlockSuccess, (state, { block }) => ({ ...state, loadingDetail: false, selected: block })),
  on(loadAdminDocumentBlockFailure, (state, { error }) => ({ ...state, loadingDetail: false, error })),
  on(createAdminDocumentBlock, (state) => ({ ...state, creating: true, mutationError: null, lastCreatedId: null })),
  on(createAdminDocumentBlockSuccess, (state, { block }) => ({
    ...state,
    creating: false,
    items: [toListItem(block), ...state.items],
    total: state.total + 1,
    selected: block,
    lastCreatedId: block.id,
  })),
  on(createAdminDocumentBlockFailure, (state, { error }) => ({ ...state, creating: false, mutationError: error })),
  on(updateAdminDocumentBlock, (state) => ({ ...state, saving: true, mutationError: null })),
  on(updateAdminDocumentBlockSuccess, (state, { block }) => ({ ...upsert(state, block), saving: false })),
  on(updateAdminDocumentBlockFailure, (state, { error }) => ({ ...state, saving: false, mutationError: error })),
  on(publishAdminDocumentBlock, (state) => ({ ...state, publishing: true, mutationError: null })),
  on(publishAdminDocumentBlockSuccess, (state, { version, block }) => ({
    ...upsert(state, block),
    publishing: false,
    versions: state.versionsId === block.id ? [version, ...state.versions] : state.versions,
  })),
  on(publishAdminDocumentBlockFailure, (state, { error }) => ({ ...state, publishing: false, mutationError: error })),
  on(archiveAdminDocumentBlock, unarchiveAdminDocumentBlock, (state) => ({
    ...state,
    archiving: true,
    mutationError: null,
  })),
  on(archiveAdminDocumentBlockSuccess, (state, { block }) => ({ ...upsert(state, block), archiving: false })),
  on(archiveAdminDocumentBlockFailure, (state, { error }) => ({ ...state, archiving: false, mutationError: error })),
  on(loadAdminDocumentBlockVersions, (state, { id }) => ({
    ...state,
    loadingVersions: true,
    error: null,
    versions: state.versionsId === id ? state.versions : [],
    versionsId: id,
  })),
  on(loadAdminDocumentBlockVersionsSuccess, (state, { id, versions }) =>
    state.versionsId === id ? { ...state, versions, loadingVersions: false } : state,
  ),
  on(loadAdminDocumentBlockVersionsFailure, (state, { error }) => ({ ...state, loadingVersions: false, error })),
  on(clearAdminDocumentBlockSelection, (state) => ({ ...state, selected: null, lastCreatedId: null })),
);
