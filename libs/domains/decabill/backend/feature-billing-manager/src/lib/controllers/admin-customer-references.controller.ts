import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import {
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
  AdminCreateCustomerReferenceDto,
  UpdateCustomerReferenceDto,
  UploadReferenceDocumentDto,
  type CustomerReferenceListResponseDto,
  type CustomerReferenceResponseDto,
  type ReferenceDocumentResponseDto,
} from '../dto/customer-reference.dto';
import { CustomerReferencesService } from '../services/customer-references.service';
import { ReferenceDocumentsService, type UploadedReferenceDocumentFile } from '../services/reference-documents.service';

import { sendReferenceDocument } from './customer-references.controller';

function adminAccess(req: RequestWithUser): { userId: string | null; isAdmin: true } {
  return { userId: getUserFromRequest(req).userId ?? null, isAdmin: true };
}

/** References of any customer of the tenant (recorded e.g. when the purchase order arrives by email or letter). */
@Controller('admin/billing/customer-references')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminCustomerReferencesController {
  constructor(
    private readonly references: CustomerReferencesService,
    private readonly documents: ReferenceDocumentsService,
  ) {}

  @Get()
  @RequireScopes('references:admin')
  async list(
    @Query('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<CustomerReferenceListResponseDto> {
    await this.references.assertCustomerInTenant(userId);

    return await this.references.list(userId, { kind, search, limit, offset });
  }

  @Get('documents/:documentId/download')
  @RequireScopes('references:admin')
  async downloadDocument(
    @Req() req: RequestWithUser,
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) documentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendReferenceDocument(
      res,
      await this.documents.download(documentId, adminAccess(req), ReferenceDocumentOwner.CUSTOMER_REFERENCE),
    );
  }

  @Delete('documents/:documentId')
  @RequireScopes('references:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDocument(
    @Req() req: RequestWithUser,
    @Param('documentId', new ParseUUIDPipe({ version: '4' })) documentId: string,
  ): Promise<void> {
    await this.documents.delete(documentId, adminAccess(req), ReferenceDocumentOwner.CUSTOMER_REFERENCE);
  }

  @Get(':id')
  @RequireScopes('references:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<CustomerReferenceResponseDto> {
    return await this.references.get(await this.references.ownerOf(id), id);
  }

  @Post()
  @RequireScopes('references:admin')
  async create(
    @Req() req: RequestWithUser,
    @Body() dto: AdminCreateCustomerReferenceDto,
  ): Promise<CustomerReferenceResponseDto> {
    await this.references.assertCustomerInTenant(dto.userId);

    return await this.references.create(dto.userId, dto, adminAccess(req));
  }

  @Patch(':id')
  @RequireScopes('references:admin')
  async update(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCustomerReferenceDto,
  ): Promise<CustomerReferenceResponseDto> {
    return await this.references.update(await this.references.ownerOf(id), id, dto, adminAccess(req));
  }

  @Delete(':id')
  @RequireScopes('references:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Req() req: RequestWithUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    await this.references.delete(await this.references.ownerOf(id), id, adminAccess(req));
  }

  @Post(':id/documents')
  @RequireScopes('references:admin')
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
      adminAccess(req),
      dto?.caption,
    );
  }
}
