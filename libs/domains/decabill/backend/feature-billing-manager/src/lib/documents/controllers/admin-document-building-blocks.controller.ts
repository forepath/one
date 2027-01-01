import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import {
  CreateDocumentBuildingBlockDto,
  UpdateDocumentBuildingBlockDto,
  type DocumentBuildingBlockResponseDto,
  type DocumentBuildingBlockVersionResponseDto,
  type PaginatedDocumentBuildingBlocksResponseDto,
} from '../dto/document-building-block.dto';
import { DocumentBuildingBlocksService } from '../services/document-building-blocks.service';

import { ensureDocumentsFullAdmin } from './document-admin-only.util';

/** Text building blocks (admins and managers; publishing admins only). */
@Controller('admin/billing/document-building-blocks')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentBuildingBlocksController {
  constructor(private readonly service: DocumentBuildingBlocksService) {}

  @Get()
  @RequireScopes('documents:admin')
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('includeArchived', new ParseBoolPipe({ optional: true })) includeArchived?: boolean,
  ): Promise<PaginatedDocumentBuildingBlocksResponseDto> {
    return await this.service.list({ limit, offset, search, includeArchived });
  }

  @Post()
  @RequireScopes('documents:admin')
  async create(
    @Body() dto: CreateDocumentBuildingBlockDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentBuildingBlockResponseDto> {
    return await this.service.create(dto, getUserFromRequest(req).userId);
  }

  @Get(':id')
  @RequireScopes('documents:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentBuildingBlockResponseDto> {
    return await this.service.get(id);
  }

  @Put(':id')
  @RequireScopes('documents:admin')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDocumentBuildingBlockDto,
  ): Promise<DocumentBuildingBlockResponseDto> {
    return await this.service.update(id, dto);
  }

  /** Publishes the draft as the next immutable version (admins only). */
  @Post(':id/publish')
  @RequireScopes('documents:admin')
  async publish(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentBuildingBlockVersionResponseDto> {
    const user = getUserFromRequest(req);

    ensureDocumentsFullAdmin(user);

    return await this.service.publish(id, user.userId);
  }

  @Post(':id/archive')
  @RequireScopes('documents:admin')
  async archive(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentBuildingBlockResponseDto> {
    return await this.service.archive(id);
  }

  @Post(':id/unarchive')
  @RequireScopes('documents:admin')
  async unarchive(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentBuildingBlockResponseDto> {
    return await this.service.unarchive(id);
  }

  @Get(':id/versions')
  @RequireScopes('documents:admin')
  async versions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentBuildingBlockVersionResponseDto[]> {
    return await this.service.listVersions(id);
  }

  @Get(':id/versions/:versionId')
  @RequireScopes('documents:admin')
  async version(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
  ): Promise<DocumentBuildingBlockVersionResponseDto> {
    return await this.service.getVersion(id, versionId);
  }
}
