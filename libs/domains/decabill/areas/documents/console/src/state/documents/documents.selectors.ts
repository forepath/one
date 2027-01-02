import { createFeatureSelector, createSelector } from '@ngrx/store';

import { DOCUMENTS_STATE, type DocumentsState } from './documents.reducer';

export const selectDocumentsState = createFeatureSelector<DocumentsState>(DOCUMENTS_STATE);

export const selectDocumentsToSign = createSelector(selectDocumentsState, (state) => state.toSign);
export const selectDocumentsToSignLoading = createSelector(selectDocumentsState, (state) => state.toSignLoading);
export const selectDocumentsToSignError = createSelector(selectDocumentsState, (state) => state.toSignError);
export const selectDocumentsItems = createSelector(selectDocumentsState, (state) => state.items);
export const selectDocumentsTotal = createSelector(selectDocumentsState, (state) => state.total);
export const selectDocumentsLoading = createSelector(selectDocumentsState, (state) => state.loading);
export const selectDocumentsError = createSelector(selectDocumentsState, (state) => state.error);
export const selectDocumentDetail = createSelector(selectDocumentsState, (state) => state.detail);
export const selectDocumentDetailLoading = createSelector(selectDocumentsState, (state) => state.detailLoading);
export const selectDocumentDetailError = createSelector(selectDocumentsState, (state) => state.detailError);
