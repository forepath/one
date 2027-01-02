import { inject, Injectable } from '@angular/core';
import type { AdminFileManagerEntry, AdminFileManagerListParams, AdminFileManagerView } from '@decabill/files-api';
import { Store } from '@ngrx/store';

import { buildFileExplorerCacheKey } from '../../utils/file-path.utils';

import {
  clearFileExplorerDocumentIdLookup,
  clearFileExplorerVerifyResult,
  collapseFileExplorerPath,
  downloadFileExplorerArchive,
  downloadFileExplorerByDocumentId,
  downloadFileExplorerFile,
  expandFileExplorerPath,
  listFileExplorerDirectory,
  refreshFileExplorer,
  reloadFileExplorer,
  setFileExplorerView,
  verifyFileExplorerFile,
} from './file-explorer.actions';
import {
  selectFileExplorerDocumentIdLookupError,
  selectFileExplorerDocumentIdLookupLoading,
  selectFileExplorerDocumentIdLookupSuccess,
  selectFileExplorerDownloadLoading,
  selectFileExplorerError,
  selectFileExplorerLoadingPath,
  selectFileExplorerState,
  selectFileExplorerVerifyError,
  selectFileExplorerVerifyLoading,
  selectFileExplorerVerifyResult,
  selectFileExplorerView,
  selectFileExplorerViewTenantId,
  selectFileTreeNodes,
} from './file-explorer.selectors';

@Injectable()
export class FileExplorerFacade {
  private readonly store = inject(Store);
  private readonly state = this.store.selectSignal(selectFileExplorerState);

  readonly view = this.store.selectSignal(selectFileExplorerView);
  readonly viewTenantId = this.store.selectSignal(selectFileExplorerViewTenantId);
  readonly nodes = this.store.selectSignal(selectFileTreeNodes);
  readonly loadingPath = this.store.selectSignal(selectFileExplorerLoadingPath);
  /** A folder could not be listed. A failed download is only a message. */
  readonly error = this.store.selectSignal(selectFileExplorerError);
  readonly isDownloading = this.store.selectSignal(selectFileExplorerDownloadLoading);
  readonly isVerifying = this.store.selectSignal(selectFileExplorerVerifyLoading);
  readonly verifyResult = this.store.selectSignal(selectFileExplorerVerifyResult);
  readonly verifyError = this.store.selectSignal(selectFileExplorerVerifyError);
  readonly isLookingUp = this.store.selectSignal(selectFileExplorerDocumentIdLookupLoading);
  readonly lookupError = this.store.selectSignal(selectFileExplorerDocumentIdLookupError);
  readonly isLookupSuccessful = this.store.selectSignal(selectFileExplorerDocumentIdLookupSuccess);

  /** Starts at the top folder of a tenant, or of all tenants together. */
  openView(view: AdminFileManagerView, viewTenantId?: string): void {
    this.store.dispatch(setFileExplorerView({ view, viewTenantId }));
    this.store.dispatch(listFileExplorerDirectory({ params: { path: '', view, viewTenantId } }));
  }

  /** Opens a folder, or closes it again. Its contents are only loaded the first time. */
  toggleFolder(path: string): void {
    const { expandedPaths, view, viewTenantId, directoriesByPath } = this.state();

    if (expandedPaths.includes(path)) {
      this.store.dispatch(collapseFileExplorerPath({ path }));

      return;
    }

    this.store.dispatch(expandFileExplorerPath({ path }));

    if (directoriesByPath[buildFileExplorerCacheKey(view, viewTenantId, path)]) return;

    this.store.dispatch(listFileExplorerDirectory({ params: this.createParams(path) }));
  }

  /** Empties the tree and loads all open folders. */
  refresh(): void {
    this.store.dispatch(refreshFileExplorer());
  }

  /** Loads all open folders in the background. */
  reload(): void {
    this.store.dispatch(reloadFileExplorer());
  }

  /** A folder comes as a zip file. */
  download({ path, type, name }: AdminFileManagerEntry): void {
    const params = this.createParams(path);

    this.store.dispatch(
      type === 'file' ? downloadFileExplorerFile({ params, fileName: name }) : downloadFileExplorerArchive({ params }),
    );
  }

  verifyFile(file: File): void {
    this.store.dispatch(verifyFileExplorerFile({ file }));
  }

  clearVerifyResult(): void {
    this.store.dispatch(clearFileExplorerVerifyResult());
  }

  downloadByDocumentId(documentId: string): void {
    this.store.dispatch(downloadFileExplorerByDocumentId({ documentId }));
  }

  clearDocumentIdLookup(): void {
    this.store.dispatch(clearFileExplorerDocumentIdLookup());
  }

  private createParams(path: string): AdminFileManagerListParams {
    const { view, viewTenantId } = this.state();

    return { path, view, viewTenantId: view === 'unified' ? undefined : (viewTenantId ?? undefined) };
  }
}
