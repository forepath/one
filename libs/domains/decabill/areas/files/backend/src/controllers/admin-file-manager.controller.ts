import {
  type AdminFileManagerListResponse,
  type AdminFileVerifyResponse,
  FILES_ADMIN_SCOPE,
} from '@decabill/files-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Controller, Get, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { FileAuthenticityService } from '../services/file-authenticity.service';
import { FileDownloadService } from '../services/file-download.service';
import { FileListingService } from '../services/file-listing.service';
import type { FileDownload, UploadedVerifyDocument } from '../types/file-explorer.types';

const toStreamableFile = ({ buffer, fileName, contentType }: FileDownload): StreamableFile =>
  new StreamableFile(buffer, {
    type: contentType ?? 'application/octet-stream',
    disposition: `attachment; filename="${fileName}"`,
  });

/** The file explorer: all stored files as folders, for administrators and managers. */
@Controller('admin/billing/files')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes(FILES_ADMIN_SCOPE)
export class AdminFileManagerController {
  constructor(
    private readonly listing: FileListingService,
    private readonly downloads: FileDownloadService,
    private readonly authenticity: FileAuthenticityService,
  ) {}

  @Get()
  async listDirectory(
    @Query('path') path?: string,
    @Query('view') view?: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<AdminFileManagerListResponse> {
    return await this.listing.listDirectory(path, view, viewTenantId);
  }

  @Post('verify')
  @UseInterceptors(FileInterceptor('document'))
  async verifyFile(@UploadedFile() document: UploadedVerifyDocument): Promise<AdminFileVerifyResponse> {
    return await this.authenticity.verifyUploadedFile(document);
  }

  @Get('by-document-id')
  async downloadByDocumentId(@Query('documentId') documentId?: string): Promise<StreamableFile> {
    return toStreamableFile(await this.downloads.downloadByDocumentId(documentId));
  }

  @Get('download')
  async downloadFile(
    @Query('path') path?: string,
    @Query('view') view?: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<StreamableFile> {
    return toStreamableFile(await this.downloads.downloadFile(path, view, viewTenantId));
  }

  @Get('archive')
  async downloadArchive(
    @Query('path') path?: string,
    @Query('view') view?: string,
    @Query('viewTenantId') viewTenantId?: string,
  ): Promise<StreamableFile> {
    return toStreamableFile(await this.downloads.downloadArchive(path, view, viewTenantId));
  }
}
