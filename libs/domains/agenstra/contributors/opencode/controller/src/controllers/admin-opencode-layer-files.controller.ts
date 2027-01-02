import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Delete, Get, Inject, Param, Post, Put, Query, Req } from '@nestjs/common';

import {
  CreateOpencodeLayerFileDto,
  OpencodeLayerFileListResponseDto,
  OpencodeLayerFileResponseDto,
  UpsertOpencodeLayerFileDto,
} from '../dto/opencode-layer-file.dto';
import { OpencodeLayerFilesService } from '../services/opencode-layer-files.service';
import { joinPathParameter } from '../utils/opencode-layer-file-path.utils';

@SignedIn()
@Controller('admin/opencode/config/files')
@RequireScopes('clients:admin')
export class AdminOpencodeLayerFilesController {
  constructor(
    private readonly layerFilesService: OpencodeLayerFilesService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get()
  async list(@Query('path') path: string | undefined, @Req() req?: object): Promise<OpencodeLayerFileListResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.layerFilesService.listGlobal(path ?? '.');
  }

  @Post()
  async create(@Body() dto: CreateOpencodeLayerFileDto, @Req() req?: object): Promise<OpencodeLayerFileResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.layerFilesService.createGlobal(dto);
  }

  @Post('ensure')
  async ensure(@Body() dto: CreateOpencodeLayerFileDto, @Req() req?: object): Promise<OpencodeLayerFileResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.layerFilesService.ensureGlobal(dto.path, dto.entryKind);
  }

  @Get('*path')
  async get(@Param('path') path: string | string[], @Req() req?: object): Promise<OpencodeLayerFileResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.layerFilesService.getGlobal(joinPathParameter(path));
  }

  @Put('*path')
  async put(
    @Param('path') path: string | string[],
    @Body() dto: UpsertOpencodeLayerFileDto,
    @Req() req?: object,
  ): Promise<OpencodeLayerFileResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.layerFilesService.putGlobal(joinPathParameter(path), dto.content ?? '');
  }

  @Delete('*path')
  async delete(@Param('path') path: string | string[], @Req() req?: object): Promise<{ ok: true }> {
    this.access.ensureAdministrator(req);
    await this.layerFilesService.deleteGlobal(joinPathParameter(path));

    return { ok: true };
  }
}
