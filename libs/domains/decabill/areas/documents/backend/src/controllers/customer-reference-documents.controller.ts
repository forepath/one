import {
  type ReferenceDocument,
  type ReferenceDocumentAccess,
  ReferenceDocumentOwner,
  type ReferenceDocumentUpload,
} from '@decabill/documents-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { DOCUMENTS_SETTINGS } from '../constants/documents.settings';
import { UploadReferenceDocumentDto } from '../dto/reference-document.dto';
import { ReferenceDocumentsService } from '../services/reference-documents.service';
import { referenceDocumentHeaders } from '../utils/reference-documents.utils';

const UUID = new ParseUUIDPipe({ version: '4' });
const OWNER = ReferenceDocumentOwner.CUSTOMER_REFERENCE;

function accessOf(req: RequestWithUser): ReferenceDocumentAccess {
  const { userId } = getUserFromRequest(req);

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, isAdmin: false };
}

/** Files of the own references, such as a signed order. */
@SignedIn()
@Controller('customer-references')
export class CustomerReferenceDocumentsController {
  constructor(private readonly documents: ReferenceDocumentsService) {}

  @Get('documents/:documentId/download')
  @RequireScopes('references:read')
  async download(
    @Req() req: RequestWithUser,
    @Param('documentId', UUID) documentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { meta, buffer } = await this.documents.download(documentId, accessOf(req), OWNER);

    res.set(referenceDocumentHeaders({ ...meta, size: buffer.length }));

    return new StreamableFile(buffer);
  }

  @Delete('documents/:documentId')
  @Unprotected('Deletes one file')
  @RequireScopes('references:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Req() req: RequestWithUser, @Param('documentId', UUID) documentId: string): Promise<void> {
    await this.documents.delete(documentId, accessOf(req), OWNER);
  }

  @Post(':id/documents')
  @Unprotected('Only adds a file')
  @RequireScopes('references:write')
  @UseInterceptors(FileInterceptor('file', { limits: buildUploadLimits(DOCUMENTS_SETTINGS.values.referenceMaxBytes) }))
  async upload(
    @Req() req: RequestWithUser,
    @Param('id', UUID) id: string,
    @UploadedFile() file: ReferenceDocumentUpload<Buffer>,
    @Body() dto: UploadReferenceDocumentDto,
  ): Promise<ReferenceDocument<Date>> {
    return await this.documents.upload(OWNER, id, file, accessOf(req), dto?.caption);
  }
}
