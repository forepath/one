import { type AdminFileManagerListResponse, AdminFileManagerView } from '@decabill/files-api';
import { Injectable } from '@nestjs/common';

import { normalizeAdminFilePath } from '../utils/file-explorer-path.utils';
import { listEntries } from '../utils/file-listing.utils';

import { FileViewService } from './file-view.service';
import { StoredFileRegistryService } from './stored-file-registry.service';

/** Lists the folders and files of the file explorer. */
@Injectable()
export class FileListingService {
  constructor(
    private readonly views: FileViewService,
    private readonly registry: StoredFileRegistryService,
  ) {}

  async listDirectory(
    rawPath?: string,
    rawView?: string,
    viewTenantId?: string,
  ): Promise<AdminFileManagerListResponse> {
    const view = this.views.resolveView(rawView);
    const folder = normalizeAdminFilePath(rawPath);
    const files = await this.views.listFiles(view, viewTenantId);
    const entries = listEntries(files, folder, await this.registry.mapByKey(files), view);

    return {
      path: folder.path,
      view,
      viewTenantId: view === AdminFileManagerView.TENANT ? this.views.resolveTenant(viewTenantId) : undefined,
      entries,
    };
  }
}
