import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ADMIN_DOCUMENTS_STATE, type AdminDocumentsState } from './admin-documents.reducer';

export const selectAdminDocumentsState = createFeatureSelector<AdminDocumentsState>(ADMIN_DOCUMENTS_STATE);

export const selectAdminDocuments = createSelector(selectAdminDocumentsState, (state) => state.items);
export const selectAdminDocumentsTotal = createSelector(selectAdminDocumentsState, (state) => state.total);
export const selectAdminDocumentsStatusFilter = createSelector(selectAdminDocumentsState, (state) => state.status);
export const selectAdminDocumentsLoading = createSelector(selectAdminDocumentsState, (state) => state.loading);
export const selectAdminDocumentsError = createSelector(selectAdminDocumentsState, (state) => state.error);

export const selectAdminDocumentsMutationError = createSelector(
  selectAdminDocumentsState,
  (state) => state.mutationError,
);
export const selectSelectedAdminDocument = createSelector(selectAdminDocumentsState, (state) => state.selected);
export const selectAdminDocumentLoadingDetail = createSelector(
  selectAdminDocumentsState,
  (state) => state.loadingDetail,
);
export const selectAdminDocumentsCreating = createSelector(selectAdminDocumentsState, (state) => state.creating);
export const selectAdminDocumentsSaving = createSelector(selectAdminDocumentsState, (state) => state.saving);
export const selectAdminDocumentsActing = createSelector(selectAdminDocumentsState, (state) => state.acting);
export const selectAdminDocumentLastCreatedId = createSelector(
  selectAdminDocumentsState,
  (state) => state.lastCreatedId,
);
export const selectAdminDocumentDeletedId = createSelector(selectAdminDocumentsState, (state) => state.deletedId);
export const selectAdminDocumentLastAction = createSelector(selectAdminDocumentsState, (state) => state.lastAction);
export const selectAdminDocumentLastDelivery = createSelector(selectAdminDocumentsState, (state) => state.lastDelivery);
export const selectAdminDocumentsIsConflict = createSelector(selectAdminDocumentsState, (state) => state.isConflict);
