import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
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
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { ReferenceDocumentOwner, referenceDocumentMaxBytes } from '../constants/customer-reference.constants';
import {
  CreateCustomerReferenceDto,
  UpdateCustomerReferenceDto,
  UploadReferenceDocumentDto,
  type CustomerReferenceListResponseDto,
  type CustomerReferenceResponseDto,
  type ReferenceDocumentResponseDto,
} from '../dto/customer-reference.dto';
import {
  attachmentResponseContentType,
  contentDispositionAttachment,
} from '../projects/controllers/project-ticket-attachments.controller';
import { CustomerReferencesService } from '../services/customer-references.service';
import { ReferenceDocumentsService, type UploadedReferenceDocumentFile } from '../services/reference-documents.service';

function customerId(req: RequestWithUser): string {
  const user = getUserFromRequest(req);

  if (!user.userId) {
    throw new BadRequestException('User not authenticated');
  }

  return user.userId;
}

/** Sends a stored reference document as a download (never rendered inline; nosniff). */
export function sendReferenceDocument(
  res: Response,
  result: { meta: ReferenceDocumentResponseDto; buffer: Buffer },
): StreamableFile {
  res.setHeader('Content-Type', attachmentResponseContentType(result.meta.contentType));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', String(result.buffer.length));
  res.setHeader('Content-Disposition', contentDispositionAttachment(result.meta.fileName));

  return new StreamableFile(result.buffer);
}

/** The caller's own references ("your reference") and their documents. */
@SignedIn()
@Controller('customer-references')
export class CustomerReferencesController {
  constructor(
    private readonly references: CustomerReferencesService,
    private readonly documents: ReferenceDocumentsService,
  ) {}

  @Get()
  @RequireScopes('references:read')
  async list(
    @Req() req: RequestWithUser,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerReferenceListResponseDto> {
    return await this.references.list(customerId(req), { kind, search, limit, offset });
  }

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

  @Get(':id')
  @RequireScopes('references:read')
  async get(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<CustomerReferenceResponseDto> {
    return await this.references.get(customerId(req), id);
  }

  @Post()
  @RequireScopes('references:write')
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateCustomerReferenceDto,
  ): Promise<CustomerReferenceResponseDto> {
    const userId = customerId(req);

    return await this.references.create(userId, dto, { userId, isAdmin: false });
  }

  @Patch(':id')
  @RequireScopes('references:write')
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerReferenceDto,
  ): Promise<CustomerReferenceResponseDto> {
    const userId = customerId(req);

    return await this.references.update(userId, id, dto, { userId, isAdmin: false });
  }

  @Delete(':id')
  @RequireScopes('references:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const userId = customerId(req);

    await this.references.delete(userId, id, { userId, isAdmin: false });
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
