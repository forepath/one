import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ADMIN_DOCUMENT_BLOCKS_STATE, type AdminDocumentBlocksState } from './admin-document-blocks.reducer';

export const selectAdminDocumentBlocksState =
  createFeatureSelector<AdminDocumentBlocksState>(ADMIN_DOCUMENT_BLOCKS_STATE);

export const selectAdminDocumentBlocks = createSelector(selectAdminDocumentBlocksState, (state) => state.items);
export const selectAdminDocumentBlocksTotal = createSelector(selectAdminDocumentBlocksState, (state) => state.total);
export const selectAdminDocumentBlocksPage = createSelector(selectAdminDocumentBlocksState, (state) => state.page);
export const selectAdminDocumentBlocksPageSize = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.pageSize,
);
export const selectAdminDocumentBlocksIncludeArchived = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.includeArchived,
);
export const selectAdminDocumentBlocksLoading = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.loading,
);
export const selectAdminDocumentBlocksError = createSelector(selectAdminDocumentBlocksState, (state) => state.error);

export const selectAdminDocumentBlocksMutationError = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.mutationError,
);
export const selectSelectedAdminDocumentBlock = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.selected,
);
export const selectAdminDocumentBlockLoadingDetail = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.loadingDetail,
);
export const selectAdminDocumentBlockVersions = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.versions,
);
export const selectAdminDocumentBlockVersionsLoading = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.loadingVersions,
);
export const selectAdminDocumentBlocksCreating = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.creating,
);
export const selectAdminDocumentBlocksSaving = createSelector(selectAdminDocumentBlocksState, (state) => state.saving);
export const selectAdminDocumentBlocksPublishing = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.publishing,
);
export const selectAdminDocumentBlocksArchiving = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.archiving,
);
export const selectAdminDocumentBlockLastCreatedId = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.lastCreatedId,
);
export const selectAdminDocumentBlocksIsConflict = createSelector(
  selectAdminDocumentBlocksState,
  (state) => state.isConflict,
);
