import { DOCUMENT_UPLOAD_MAX_BYTES } from '@decabill/documents-api';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { DocumentSourcesService } from '../services/document-sources.service';
import type { DocumentSourceUploadResult, UploadedDocumentSourceFile } from '../types/document-sources.types';

/** Uploaded source PDFs of documents and templates (admins and managers; `documents:admin`). */
@Controller('admin/billing/document-sources')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentSourcesController {
  constructor(private readonly sources: DocumentSourcesService) {}

  /** Multipart field `document`: PDF only (content sniffed), at most 15 MiB; rewritten once and archived. */
  @Post()
  @RequireScopes('documents:admin')
  @UseInterceptors(FileInterceptor('document', { limits: { fileSize: DOCUMENT_UPLOAD_MAX_BYTES, files: 1 } }))
  async upload(@UploadedFile() document?: UploadedDocumentSourceFile): Promise<DocumentSourceUploadResult> {
    return await this.sources.upload(document);
  }

  /** The (normalized) PDF for the editor's page viewer. */
  @Get(':storedFileId')
  @RequireScopes('documents:admin')
  @Header('Cache-Control', 'private, no-store')
  async read(
    @Param('storedFileId', new ParseUUIDPipe({ version: '4' })) storedFileId: string,
  ): Promise<StreamableFile> {
    const { buffer, filename } = await this.sources.read(storedFileId);

    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }
}
