import type { AdminFileManagerEntry, AdminFileManagerView, AdminFileVerifyResponse } from '@decabill/files-api';
import { createReducer, on } from '@ngrx/store';

import { isPathOrDescendant } from '../../utils/file-path.utils';

import {
  clearFileExplorerDocumentIdLookup,
  clearFileExplorerVerifyResult,
  collapseFileExplorerPath,
  downloadFileExplorerArchive,
  downloadFileExplorerArchiveFailure,
  downloadFileExplorerArchiveSuccess,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerByDocumentIdFailure,
  downloadFileExplorerByDocumentIdSuccess,
  downloadFileExplorerFile,
  downloadFileExplorerFileFailure,
  downloadFileExplorerFileSuccess,
  expandFileExplorerPath,
  listFileExplorerDirectory,
  listFileExplorerDirectoryFailure,
  listFileExplorerDirectorySuccess,
  refreshFileExplorer,
  reloadFileExplorerDirectorySuccess,
  setFileExplorerView,
  verifyFileExplorerFile,
  verifyFileExplorerFileFailure,
  verifyFileExplorerFileSuccess,
} from './file-explorer.actions';

export const FILE_EXPLORER_STATE = 'fileExplorer';

export interface FileExplorerState {
  view: AdminFileManagerView;
  viewTenantId: string | null;
  directoriesByPath: Record<string, AdminFileManagerEntry[]>;
  expandedPaths: string[];
  loadingPath: string | null;
  error: string | null;
  downloadLoading: boolean;
  /** Failed file / archive download (a toast on the page); `error` holds listing errors only. */
  downloadError: string | null;
  verifyLoading: boolean;
  verifyResult: AdminFileVerifyResponse | null;
  verifyError: string | null;
  documentIdLookupLoading: boolean;
  documentIdLookupError: string | null;
  documentIdLookupSuccess: boolean;
}

export const INITIAL_FILE_EXPLORER_STATE: FileExplorerState = {
  view: 'tenant',
  viewTenantId: null,
  directoriesByPath: {},
  expandedPaths: [''],
  loadingPath: null,
  error: null,
  downloadLoading: false,
  downloadError: null,
  verifyLoading: false,
  verifyResult: null,
  verifyError: null,
  documentIdLookupLoading: false,
  documentIdLookupError: null,
  documentIdLookupSuccess: false,
};

export const fileExplorerReducer = createReducer(
  INITIAL_FILE_EXPLORER_STATE,
  on(setFileExplorerView, (state, { view, viewTenantId }) => ({
    ...state,
    view,
    viewTenantId: view === 'unified' ? null : (viewTenantId ?? state.viewTenantId),
    directoriesByPath: {},
    expandedPaths: [''],
    error: null,
  })),
  on(expandFileExplorerPath, (state, { path }) => ({
    ...state,
    expandedPaths: state.expandedPaths.includes(path) ? state.expandedPaths : [...state.expandedPaths, path],
  })),
  on(collapseFileExplorerPath, (state, { path }) => ({
    ...state,
    expandedPaths:
      path === '' ? [''] : state.expandedPaths.filter((expandedPath) => !isPathOrDescendant(expandedPath, path)),
  })),
  on(refreshFileExplorer, (state) => ({
    ...state,
    directoriesByPath: {},
    loadingPath: '',
    error: null,
  })),
  on(listFileExplorerDirectory, (state, { params }) => ({
    ...state,
    loadingPath: params.path ?? '',
    error: null,
    view: params.view ?? state.view,
    viewTenantId: (params.view ?? state.view) === 'unified' ? null : (params.viewTenantId ?? state.viewTenantId),
  })),
  on(listFileExplorerDirectorySuccess, (state, { cacheKey, path, view, viewTenantId, entries }) => ({
    ...state,
    loadingPath: state.loadingPath === path ? null : state.loadingPath,
    view,
    viewTenantId,
    directoriesByPath: {
      ...state.directoriesByPath,
      [cacheKey]: entries,
    },
    expandedPaths: state.expandedPaths.includes(path) ? state.expandedPaths : [...state.expandedPaths, path],
  })),
  // Only folders that are shown now. Another view or a refresh has emptied the list in between.
  on(reloadFileExplorerDirectorySuccess, (state, { cacheKey, entries }) =>
    state.directoriesByPath[cacheKey]
      ? { ...state, directoriesByPath: { ...state.directoriesByPath, [cacheKey]: entries } }
      : state,
  ),
  on(listFileExplorerDirectoryFailure, (state, { error }) => ({
    ...state,
    loadingPath: null,
    error,
  })),
  on(downloadFileExplorerFile, (state) => ({ ...state, downloadLoading: true, downloadError: null })),
  on(downloadFileExplorerFileSuccess, (state) => ({ ...state, downloadLoading: false })),
  on(downloadFileExplorerFileFailure, (state, { error }) => ({
    ...state,
    downloadLoading: false,
    downloadError: error,
  })),
  on(downloadFileExplorerArchive, (state) => ({ ...state, downloadLoading: true, downloadError: null })),
  on(downloadFileExplorerArchiveSuccess, (state) => ({ ...state, downloadLoading: false })),
  on(downloadFileExplorerArchiveFailure, (state, { error }) => ({
    ...state,
    downloadLoading: false,
    downloadError: error,
  })),
  on(verifyFileExplorerFile, (state) => ({
    ...state,
    verifyLoading: true,
    verifyError: null,
    verifyResult: null,
  })),
  on(verifyFileExplorerFileSuccess, (state, { result }) => ({
    ...state,
    verifyLoading: false,
    verifyResult: result,
  })),
  on(verifyFileExplorerFileFailure, (state, { error }) => ({
    ...state,
    verifyLoading: false,
    verifyError: error,
  })),
  on(clearFileExplorerVerifyResult, (state) => ({
    ...state,
    verifyLoading: false,
    verifyResult: null,
    verifyError: null,
  })),
  on(downloadFileExplorerByDocumentId, (state) => ({
    ...state,
    documentIdLookupLoading: true,
    documentIdLookupError: null,
    documentIdLookupSuccess: false,
  })),
  on(downloadFileExplorerByDocumentIdSuccess, (state) => ({
    ...state,
    documentIdLookupLoading: false,
    documentIdLookupSuccess: true,
  })),
  on(downloadFileExplorerByDocumentIdFailure, (state, { error }) => ({
    ...state,
    documentIdLookupLoading: false,
    documentIdLookupError: error,
    documentIdLookupSuccess: false,
  })),
  on(clearFileExplorerDocumentIdLookup, (state) => ({
    ...state,
    documentIdLookupLoading: false,
    documentIdLookupError: null,
    documentIdLookupSuccess: false,
  })),
);
