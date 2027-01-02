import { createFeatureSelector, createSelector } from '@ngrx/store';

import { listTreeNodes } from '../../utils/file-tree.utils';

import { FILE_EXPLORER_STATE, type FileExplorerState } from './file-explorer.reducer';

export const selectFileExplorerState = createFeatureSelector<FileExplorerState>(FILE_EXPLORER_STATE);

export const selectFileExplorerView = createSelector(selectFileExplorerState, (state) => state.view);

export const selectFileExplorerViewTenantId = createSelector(selectFileExplorerState, (state) => state.viewTenantId);

export const selectFileExplorerError = createSelector(selectFileExplorerState, (state) => state.error);
export const selectFileExplorerDownloadError = createSelector(selectFileExplorerState, (state) => state.downloadError);

export const selectFileExplorerDownloadLoading = createSelector(
  selectFileExplorerState,
  (state) => state.downloadLoading,
);

export const selectFileExplorerLoadingPath = createSelector(selectFileExplorerState, (state) => state.loadingPath);

export const selectFileExplorerExpandedPaths = createSelector(selectFileExplorerState, (state) => state.expandedPaths);

export const selectFileExplorerVerifyLoading = createSelector(selectFileExplorerState, (state) => state.verifyLoading);

export const selectFileExplorerVerifyResult = createSelector(selectFileExplorerState, (state) => state.verifyResult);

export const selectFileExplorerVerifyError = createSelector(selectFileExplorerState, (state) => state.verifyError);

export const selectFileExplorerDocumentIdLookupLoading = createSelector(
  selectFileExplorerState,
  (state) => state.documentIdLookupLoading,
);

export const selectFileExplorerDocumentIdLookupError = createSelector(
  selectFileExplorerState,
  (state) => state.documentIdLookupError,
);

export const selectFileExplorerDocumentIdLookupSuccess = createSelector(
  selectFileExplorerState,
  (state) => state.documentIdLookupSuccess,
);

/** The open folders and their entries from top to bottom. */
export const selectFileTreeNodes = createSelector(selectFileExplorerState, listTreeNodes);
