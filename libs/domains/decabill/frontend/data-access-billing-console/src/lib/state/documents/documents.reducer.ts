import { createReducer, on } from '@ngrx/store';

import type { CustomerDocumentDetail, CustomerDocumentListItem } from '../../types/documents-customer.types';

import {
  clearDocumentDetail,
  loadDocumentDetail,
  loadDocumentDetailFailure,
  loadDocumentDetailSuccess,
  loadDocuments,
  loadDocumentsFailure,
  loadDocumentsSuccess,
  loadDocumentsToSign,
  loadDocumentsToSignFailure,
  loadDocumentsToSignSuccess,
} from './documents.actions';

export interface DocumentsState {
  toSign: CustomerDocumentListItem[];
  toSignLoading: boolean;
  toSignError: string | null;
  items: CustomerDocumentListItem[];
  total: number;
  loading: boolean;
  error: string | null;
  detail: CustomerDocumentDetail | null;
  detailLoading: boolean;
  detailError: string | null;
}

export const initialDocumentsState: DocumentsState = {
  toSign: [],
  toSignLoading: false,
  toSignError: null,
  items: [],
  total: 0,
  loading: false,
  error: null,
  detail: null,
  detailLoading: false,
  detailError: null,
};

export const documentsReducer = createReducer(
  initialDocumentsState,
  on(loadDocumentsToSign, (state) => ({ ...state, toSignLoading: true, toSignError: null })),
  on(loadDocumentsToSignSuccess, (state, { page }) => ({
    ...state,
    toSign: page.items.filter((item) => item.myParty?.canSign === true),
    toSignLoading: false,
  })),
  on(loadDocumentsToSignFailure, (state, { error }) => ({ ...state, toSignLoading: false, toSignError: error })),
  on(loadDocuments, (state) => ({ ...state, loading: true, error: null })),
  on(loadDocumentsSuccess, (state, { page }) => ({ ...state, items: page.items, total: page.total, loading: false })),
  on(loadDocumentsFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadDocumentDetail, (state, { id }) => ({
    ...state,
    detail: state.detail?.id === id ? state.detail : null,
    detailLoading: true,
    detailError: null,
  })),
  on(loadDocumentDetailSuccess, (state, { document }) => ({ ...state, detail: document, detailLoading: false })),
  on(loadDocumentDetailFailure, (state, { error }) => ({ ...state, detailLoading: false, detailError: error })),
  on(clearDocumentDetail, (state) => ({ ...state, detail: null, detailError: null, detailLoading: false })),
);
