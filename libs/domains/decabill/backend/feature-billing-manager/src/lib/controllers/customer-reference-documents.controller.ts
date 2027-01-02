import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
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

import { ReferenceDocumentOwner, referenceDocumentMaxBytes } from '../constants/customer-reference.constants';
import { type ReferenceDocumentResponseDto, UploadReferenceDocumentDto } from '../dto/customer-reference.dto';
import { ReferenceDocumentsService, type UploadedReferenceDocumentFile } from '../services/reference-documents.service';
import { sendReferenceDocument } from '../utils/reference-download.utils';

function customerId(req: RequestWithUser): string {
  const user = getUserFromRequest(req);

  if (!user.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return user.userId;
}

/** Files of the caller's own references. The references themselves belong to the area profiles. */
@SignedIn()
@Controller('customer-references')
export class CustomerReferenceDocumentsController {
  constructor(private readonly documents: ReferenceDocumentsService) {}

  @Get('documents/:documentId/download')
  @RequireScopes('references:read')
  async downloadDocument(
    @Req() req: RequestWithUser,
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) documentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendReferenceDocument(
      res,
      await this.documents.download(
        documentId,
        { userId: customerId(req), isAdmin: false },
        ReferenceDocumentOwner.CUSTOMER_REFERENCE,
      ),
    );
  }

  @Delete('documents/:documentId')
  @RequireScopes('references:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDocument(
    @Req() req: RequestWithUser,
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) documentId: string,
  ): Promise<void> {
    await this.documents.delete(
      documentId,
      { userId: customerId(req), isAdmin: false },
      ReferenceDocumentOwner.CUSTOMER_REFERENCE,
    );
  }

  @Post(':id/documents')
  @RequireScopes('references:write')
  @UseInterceptors(FileInterceptor('file', { limits: buildUploadLimits(referenceDocumentMaxBytes()) }))
  async uploadDocument(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFile() file: UploadedReferenceDocumentFile,
    @Body() dto: UploadReferenceDocumentDto,
  ): Promise<ReferenceDocumentResponseDto> {
    return await this.documents.upload(
      ReferenceDocumentOwner.CUSTOMER_REFERENCE,
      id,
      file,
      { userId: customerId(req), isAdmin: false },
      dto?.caption,
    );
  }
}
