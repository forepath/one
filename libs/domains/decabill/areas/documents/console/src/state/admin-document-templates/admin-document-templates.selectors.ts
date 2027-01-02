import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ADMIN_DOCUMENT_TEMPLATES_STATE, type AdminDocumentTemplatesState } from './admin-document-templates.reducer';

export const selectAdminDocumentTemplatesState =
  createFeatureSelector<AdminDocumentTemplatesState>(ADMIN_DOCUMENT_TEMPLATES_STATE);

export const selectAdminDocumentTemplates = createSelector(selectAdminDocumentTemplatesState, (state) => state.items);
export const selectAdminDocumentTemplatesTotal = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.total,
);
export const selectAdminDocumentTemplatesPage = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.page,
);
export const selectAdminDocumentTemplatesPageSize = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.pageSize,
);
export const selectAdminDocumentTemplatesIncludeArchived = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.includeArchived,
);
export const selectAdminDocumentTemplatesLoading = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.loading,
);
export const selectAdminDocumentTemplatesError = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.error,
);

export const selectAdminDocumentTemplatesMutationError = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.mutationError,
);
export const selectSelectedAdminDocumentTemplate = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.selected,
);
export const selectAdminDocumentTemplateLoadingDetail = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.loadingDetail,
);
export const selectAdminDocumentTemplateVersions = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.versions,
);
export const selectAdminDocumentTemplateVersionsLoading = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.loadingVersions,
);
export const selectAdminDocumentTemplatesCreating = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.creating,
);
export const selectAdminDocumentTemplatesSaving = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.saving,
);
export const selectAdminDocumentTemplatesPublishing = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.publishing,
);
export const selectAdminDocumentTemplatesArchiving = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.archiving,
);
export const selectAdminDocumentTemplateLastCreatedId = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.lastCreatedId,
);
export const selectAdminDocumentTemplatesIsConflict = createSelector(
  selectAdminDocumentTemplatesState,
  (state) => state.isConflict,
);
