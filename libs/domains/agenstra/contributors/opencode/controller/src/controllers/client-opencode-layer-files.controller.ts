import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';

import {
  CreateOpencodeLayerFileDto,
  OpencodeLayerFileListResponseDto,
  OpencodeLayerFileResponseDto,
  UpsertOpencodeLayerFileDto,
} from '../dto/opencode-layer-file.dto';
import { OpencodeLayerFilesService } from '../services/opencode-layer-files.service';
import { joinPathParameter } from '../utils/opencode-layer-file-path.utils';

@SignedIn()
@Controller('clients/:id/opencode/config/files')
export class ClientOpencodeLayerFilesController {
  constructor(
    private readonly layerFilesService: OpencodeLayerFilesService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get()
  @RequireScopes('clients:read')
  async list(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Query('path') path: string | undefined,
    @Req() req?: object,
  ): Promise<OpencodeLayerFileListResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.layerFilesService.listWorkspace(clientId, path ?? '.');
  }

  @Post()
  @RequireScopes('clients:write')
  async create(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Body() dto: CreateOpencodeLayerFileDto,
    @Req() req?: object,
  ): Promise<OpencodeLayerFileResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.layerFilesService.createWorkspace(clientId, dto);
  }

  @Post('ensure')
  @RequireScopes('clients:write')
  async ensure(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Body() dto: CreateOpencodeLayerFileDto,
    @Req() req?: object,
  ): Promise<OpencodeLayerFileResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.layerFilesService.ensureWorkspace(clientId, dto.path, dto.entryKind);
  }

  @Get('*path')
  @RequireScopes('clients:read')
  async get(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('path') path: string | string[],
    @Req() req?: object,
  ): Promise<OpencodeLayerFileResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.layerFilesService.getWorkspace(clientId, joinPathParameter(path));
  }

  @Put('*path')
  @RequireScopes('clients:write')
  async put(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('path') path: string | string[],
    @Body() dto: UpsertOpencodeLayerFileDto,
    @Req() req?: object,
  ): Promise<OpencodeLayerFileResponseDto> {
    await this.access.ensureManagementAccess(clientId, req);

    return await this.layerFilesService.putWorkspace(clientId, joinPathParameter(path), dto.content ?? '');
  }

  @Delete('*path')
  @RequireScopes('clients:write')
  async delete(
    @Param('id', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('path') path: string | string[],
    @Req() req?: object,
  ): Promise<{ ok: true }> {
    await this.access.ensureManagementAccess(clientId, req);
    await this.layerFilesService.deleteWorkspace(clientId, joinPathParameter(path));

    return { ok: true };
  }
}
