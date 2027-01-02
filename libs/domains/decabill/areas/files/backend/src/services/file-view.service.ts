import { AdminFileManagerView, FILE_LOCATIONS, type FileLocation, type FileLocationsApi } from '@decabill/files-api';
import { TENANT_VIEWS, type TenantViewsApi } from '@forepath/decabill/backend/util-contributor-host';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import {
  getTenantIdOrDefault,
  parseConfiguredTenants,
  runWithTenantId,
} from '@forepath/shared/backend/util-http-context';
import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';

import { REGISTERED_FILE_SCOPES, UNIFIED_FILES_FOLDER } from '../constants/file-explorer.constants';
import { StoredFilesRepository } from '../repositories/stored-files.repository';
import type { ListedFile } from '../types/file-explorer.types';
import { isAdminFileManagerView } from '../utils/file-explorer-path.utils';
import { toListedFile } from '../utils/file-listing.utils';

/** Which files a person sees in the file explorer: those of one tenant, or of all tenants side by side. */
@Injectable()
export class FileViewService {
  constructor(
    private readonly storedFiles: StoredFilesRepository,
    @Inject(FILE_LOCATIONS) private readonly locations: FileLocationsApi,
    @Inject(TENANT_VIEWS) private readonly tenantViews: TenantViewsApi,
  ) {}

  resolveView(rawView?: string): AdminFileManagerView {
    const view = (rawView ?? AdminFileManagerView.TENANT).trim();

    if (!isAdminFileManagerView(view)) {
      throw new BadRequestException('View must be tenant or unified');
    }

    if (view === AdminFileManagerView.UNIFIED && !this.tenantViews.isGlobalViewsAllowed(getTenantIdOrDefault())) {
      throw new ForbiddenException('Unified file explorer access is not allowed for this tenant');
    }

    return view;
  }

  resolveTenant(viewTenantId?: string): string {
    return this.tenantViews.resolveViewTenant(viewTenantId);
  }

  /** Files of other tenants only for those who may see all tenants. */
  filterReadable<T extends { tenantId: string }>(rows: readonly T[]): T[] {
    const tenantId = getTenantIdOrDefault();

    return this.tenantViews.isGlobalViewsAllowed(tenantId)
      ? [...rows]
      : rows.filter((row) => row.tenantId === tenantId);
  }

  async listFiles(view: AdminFileManagerView, viewTenantId?: string): Promise<ListedFile[]> {
    if (view === AdminFileManagerView.TENANT) {
      return (await this.listOfTenant(this.resolveTenant(viewTenantId))).map((file) => toListedFile(file));
    }

    const files: ListedFile[] = [];

    for (const tenantId of parseConfiguredTenants()) {
      files.push(...(await this.listOfTenant(tenantId)).map((file) => toListedFile(file, tenantId)));
    }

    const unified = await this.locations.listUnifiedFiles();

    return [...files, ...unified.map((file) => toListedFile(file, UNIFIED_FILES_FOLDER))];
  }

  private async listOfTenant(tenantId: string): Promise<FileLocation[]> {
    return await runWithTenantId(tenantId, async () => {
      const files = [...(await this.locations.listFiles(tenantId))];

      for (const scope of REGISTERED_FILE_SCOPES) {
        // A receipt is shown as soon as its place is reserved.
        const includeReserved = scope === FileStorageScope.accountingReceipts;
        const rows = await this.storedFiles.listOfTenant(tenantId, scope, { includeReserved });

        files.push(...rows.map(({ storageKey, createdAt }) => ({ tenantId, scope, storageKey, updatedAt: createdAt })));
      }

      return files;
    });
  }
}
