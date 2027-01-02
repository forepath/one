import type {
  DocumentBuildingBlockResponse,
  DocumentBuildingBlockVersionResponse,
  PaginatedDocumentBuildingBlocksResponse,
} from '@decabill/documents-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Protected, Unprotected } from '@forepath/shared/backend/util-versions';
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

import { DOCUMENT_BUILDING_BLOCK_ENTRY_VERSION } from '../constants/document-versions.constants';
import { CreateDocumentBuildingBlockDto, UpdateDocumentBuildingBlockDto } from '../dto/document-building-block.dto';
import { DocumentBuildingBlocksService } from '../services/document-building-blocks.service';
import { assertCanPublish } from '../utils/document-admin-only.utils';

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
  ): Promise<PaginatedDocumentBuildingBlocksResponse> {
    return await this.service.list({ limit, offset, search, includeArchived });
  }

  @Post()
  @RequireScopes('documents:admin')
  async create(
    @Body() dto: CreateDocumentBuildingBlockDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentBuildingBlockResponse> {
    return await this.service.create(dto, getUserFromRequest(req).userId);
  }

  @Get(':id')
  @RequireScopes('documents:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentBuildingBlockResponse> {
    return await this.service.get(id);
  }

  @Put(':id')
  @Protected(DOCUMENT_BUILDING_BLOCK_ENTRY_VERSION, {
    current: (blocks: AdminDocumentBuildingBlocksController, request) => blocks.get(String(request.params['id'])),
  })
  @RequireScopes('documents:admin')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDocumentBuildingBlockDto,
  ): Promise<DocumentBuildingBlockResponse> {
    return await this.service.update(id, dto);
  }

  /** Publishes the draft as the next immutable version (admins only). */
  @Post(':id/publish')
  @Unprotected('Only publishes the saved draft')
  @RequireScopes('documents:admin')
  async publish(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentBuildingBlockVersionResponse> {
    const user = getUserFromRequest(req);

    assertCanPublish(user);

    return await this.service.publish(id, user.userId);
  }

  @Post(':id/archive')
  @Unprotected('Only archives, the content stays as it is')
  @RequireScopes('documents:admin')
  async archive(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentBuildingBlockResponse> {
    return await this.service.archive(id);
  }

  @Post(':id/unarchive')
  @Unprotected('Only brings it back, the content stays as it is')
  @RequireScopes('documents:admin')
  async unarchive(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentBuildingBlockResponse> {
    return await this.service.unarchive(id);
  }

  @Get(':id/versions')
  @RequireScopes('documents:admin')
  async versions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentBuildingBlockVersionResponse[]> {
    return await this.service.listVersions(id);
  }

  @Get(':id/versions/:versionId')
  @RequireScopes('documents:admin')
  async version(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
  ): Promise<DocumentBuildingBlockVersionResponse> {
    return await this.service.getVersion(id, versionId);
  }
}
