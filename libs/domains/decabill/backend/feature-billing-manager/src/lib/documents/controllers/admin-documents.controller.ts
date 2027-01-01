import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';

import { DOCUMENT_LINK_TYPES, DocumentStatus, type DocumentLinkType } from '../constants/document.constants';
import {
  CreateAdminDocumentDto,
  DocumentLinkInputDto,
  PreviewAdminDocumentDto,
  ReplaceDocumentPartyDto,
  UpdateAdminDocumentDto,
  VoidAdminDocumentDto,
  type AdminDocumentDetailResponseDto,
  type PaginatedAdminDocumentsResponseDto,
} from '../dto/document.dto';
import { DocumentsAdminService } from '../services/documents-admin.service';

const MAX_LIST_LIMIT = 100;
const UUID = new ParseUUIDPipe({ version: '4' });

function pdf(buffer: Buffer, filename: string, disposition: 'inline' | 'attachment'): StreamableFile {
  return new StreamableFile(buffer, { type: 'application/pdf', disposition: `${disposition}; filename="${filename}"` });
}

/** Signable documents (admins and managers; `documents:admin`). */
@Controller('admin/billing/documents')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentsController {
  constructor(private readonly service: DocumentsAdminService) {}

  /** List; `linkType` + `targetId` list the documents linked to one object (Documents sections). */
  @Get()
  @RequireScopes('documents:admin')
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('linkType') linkType?: string,
    @Query('targetId', new ParseUUIDPipe({ version: '4', optional: true })) targetId?: string,
  ): Promise<PaginatedAdminDocumentsResponseDto> {
    if (status && !(Object.values(DocumentStatus) as string[]).includes(status)) {
      throw new BadRequestException('Unknown status');
    }

    if (linkType && !(DOCUMENT_LINK_TYPES as readonly string[]).includes(linkType)) {
      throw new BadRequestException('Unknown link type');
    }

    return await this.service.list({
      limit: Math.min(Math.max(limit ?? 20, 1), MAX_LIST_LIMIT),
      offset: Math.max(offset ?? 0, 0),
      status: status as DocumentStatus | undefined,
      search,
      linkType: linkType as DocumentLinkType | undefined,
      targetId,
    });
  }

  @Post()
  @RequireScopes('documents:admin')
  async create(
    @Body() dto: CreateAdminDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.create(dto, getUserFromRequest(req)?.userId);
  }

  @Get(':id')
  @RequireScopes('documents:admin')
  async get(@Param('id', UUID) id: string): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.get(id);
  }

  @Put(':id')
  @RequireScopes('documents:admin')
  async update(
    @Param('id', UUID) id: string,
    @Body() dto: UpdateAdminDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.update(id, dto, getUserFromRequest(req)?.userId);
  }

  @Delete(':id')
  @RequireScopes('documents:admin')
  async delete(@Param('id', UUID) id: string, @Req() req: RequestWithUser): Promise<void> {
    await this.service.delete(id, getUserFromRequest(req)?.userId);
  }

  /** PDF preview of a draft (optionally of unsaved editor state); sent documents return their content PDF. */
  @Post(':id/preview')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async preview(@Param('id', UUID) id: string, @Body() dto: PreviewAdminDocumentDto): Promise<StreamableFile> {
    return pdf(await this.service.preview(id, dto), 'document-preview.pdf', 'inline');
  }

  @Post(':id/send')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async send(@Param('id', UUID) id: string, @Req() req: RequestWithUser): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.send(id, getUserFromRequest(req)?.userId);
  }

  @Post(':id/void')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async void(
    @Param('id', UUID) id: string,
    @Body() dto: VoidAdminDocumentDto,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.void(id, dto.reason, getUserFromRequest(req)?.userId);
  }

  @Post(':id/parties/:partyId/replace')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async replaceParty(
    @Param('id', UUID) id: string,
    @Param('partyId', UUID) partyId: string,
    @Body() dto: ReplaceDocumentPartyDto,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.replaceParty(id, partyId, dto, getUserFromRequest(req)?.userId);
  }

  @Post(':id/resend/:partyId')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async resend(
    @Param('id', UUID) id: string,
    @Param('partyId', UUID) partyId: string,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.resendInvitation(id, partyId, getUserFromRequest(req)?.userId);
  }

  /** The frozen content PDF every signer signs. */
  @Get(':id/content')
  @RequireScopes('documents:admin')
  async content(@Param('id', UUID) id: string): Promise<StreamableFile> {
    const file = await this.service.readContent(id);

    return pdf(file.buffer, file.filename, 'attachment');
  }

  /** The final signed PDF (completed documents). */
  @Get(':id/final')
  @RequireScopes('documents:admin')
  async final(@Param('id', UUID) id: string): Promise<StreamableFile> {
    const file = await this.service.readFinal(id);

    return pdf(file.buffer, file.filename, 'attachment');
  }

  @Post(':id/links')
  @RequireScopes('documents:admin')
  async addLink(
    @Param('id', UUID) id: string,
    @Body() dto: DocumentLinkInputDto,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.addLink(id, dto, getUserFromRequest(req)?.userId);
  }

  @Delete(':id/links/:linkId')
  @RequireScopes('documents:admin')
  async removeLink(
    @Param('id', UUID) id: string,
    @Param('linkId', UUID) linkId: string,
    @Req() req: RequestWithUser,
  ): Promise<AdminDocumentDetailResponseDto> {
    return await this.service.removeLink(id, linkId, getUserFromRequest(req)?.userId);
  }
}
