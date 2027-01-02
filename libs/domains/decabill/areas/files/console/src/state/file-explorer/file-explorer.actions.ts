import type {
  AdminFileManagerEntry,
  AdminFileManagerListParams,
  AdminFileManagerView,
  AdminFileVerifyResponse,
} from '@decabill/files-api';
import { createAction, props } from '@ngrx/store';

export const listFileExplorerDirectory = createAction(
  '[FileExplorer] List Directory',
  props<{ params: AdminFileManagerListParams }>(),
);

export const listFileExplorerDirectorySuccess = createAction(
  '[FileExplorer] List Directory Success',
  props<{
    cacheKey: string;
    path: string;
    view: AdminFileManagerView;
    viewTenantId: string | null;
    entries: AdminFileManagerEntry[];
  }>(),
);

export const listFileExplorerDirectoryFailure = createAction(
  '[FileExplorer] List Directory Failure',
  props<{ error: string }>(),
);

export const setFileExplorerView = createAction(
  '[FileExplorer] Set View',
  props<{ view: AdminFileManagerView; viewTenantId?: string | null }>(),
);

export const expandFileExplorerPath = createAction('[FileExplorer] Expand Path', props<{ path: string }>());

export const collapseFileExplorerPath = createAction('[FileExplorer] Collapse Path', props<{ path: string }>());

export const refreshFileExplorer = createAction('[FileExplorer] Refresh');

export const downloadFileExplorerFile = createAction(
  '[FileExplorer] Download File',
  props<{ params: AdminFileManagerListParams; fileName?: string }>(),
);

export const downloadFileExplorerFileSuccess = createAction('[FileExplorer] Download File Success');

export const downloadFileExplorerFileFailure = createAction(
  '[FileExplorer] Download File Failure',
  props<{ error: string }>(),
);

export const downloadFileExplorerArchive = createAction(
  '[FileExplorer] Download Archive',
  props<{ params: AdminFileManagerListParams; fileName?: string }>(),
);

export const downloadFileExplorerArchiveSuccess = createAction('[FileExplorer] Download Archive Success');

export const downloadFileExplorerArchiveFailure = createAction(
  '[FileExplorer] Download Archive Failure',
  props<{ error: string }>(),
);

export const verifyFileExplorerFile = createAction('[FileExplorer] Verify File', props<{ file: File }>());

export const verifyFileExplorerFileSuccess = createAction(
  '[FileExplorer] Verify File Success',
  props<{ result: AdminFileVerifyResponse }>(),
);

export const verifyFileExplorerFileFailure = createAction(
  '[FileExplorer] Verify File Failure',
  props<{ error: string }>(),
);

export const clearFileExplorerVerifyResult = createAction('[FileExplorer] Clear Verify Result');

export const downloadFileExplorerByDocumentId = createAction(
  '[FileExplorer] Download By Document Id',
  props<{ documentId: string }>(),
);

export const downloadFileExplorerByDocumentIdSuccess = createAction('[FileExplorer] Download By Document Id Success');

export const downloadFileExplorerByDocumentIdFailure = createAction(
  '[FileExplorer] Download By Document Id Failure',
  props<{ error: string }>(),
);

export const clearFileExplorerDocumentIdLookup = createAction('[FileExplorer] Clear Document Id Lookup');

/** Files have changed on the server. What is open stays open and is loaded again in the background. */
export const reloadFileExplorer = createAction('[FileExplorer] Reload');

export const reloadFileExplorerDirectorySuccess = createAction(
  '[FileExplorer] Reload Directory Success',
  props<{ cacheKey: string; entries: AdminFileManagerEntry[] }>(),
);
