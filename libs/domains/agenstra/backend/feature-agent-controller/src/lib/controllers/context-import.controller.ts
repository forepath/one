/**
 * Atlassian connections and context import configs (`/connections/atlassian`).
 *
 * Security: all routes are admin-only (or API key) via {@link ContextImportController.assertAdmin} and require the
 * `connections:admin` PAT scope. Encrypted Atlassian credentials (API tokens, OAuth client secrets) are never returned
 * from list/get connection APIs. The scheduler runs only
 * configs loaded from the database and does not accept arbitrary client IDs from HTTP.
 */
import {
  getUserFromRequest,
  isAdministrativeRole,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
} from '@forepath/identity/backend';
import { boundedPageLimit, boundedPageOffset } from '@forepath/shared/backend/util-security';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CONTEXT_IMPORT_THROTTLE } from '../constants/route-throttles.constants';
import {
  AtlassianConnectionTestResultDto,
  AtlassianSiteConnectionResponseDto,
} from '../dto/context-import/atlassian-site-connection-response.dto';
import { CreateAtlassianSiteConnectionDto } from '../dto/context-import/create-atlassian-site-connection.dto';
import { CreateExternalImportConfigDto } from '../dto/context-import/create-external-import-config.dto';
import { ExternalImportConfigResponseDto } from '../dto/context-import/external-import-config-response.dto';
import { UpdateAtlassianSiteConnectionDto } from '../dto/context-import/update-atlassian-site-connection.dto';
import { UpdateExternalImportConfigDto } from '../dto/context-import/update-external-import-config.dto';
import { AtlassianImportProvider } from '../providers/import/atlassian-external-import.provider';
import { AtlassianSiteConnectionService } from '../services/atlassian-site-connection.service';
import { ContextImportOrchestratorService } from '../services/context-import-orchestrator.service';
import { ExternalImportConfigService } from '../services/external-import-config.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';

@SignedIn()
@Controller('connections/atlassian')
@RequireScopes('connections:admin')
export class ContextImportController {
  constructor(
    private readonly connections: AtlassianSiteConnectionService,
    private readonly configs: ExternalImportConfigService,
    private readonly orchestrator: ContextImportOrchestratorService,
    private readonly markers: ExternalImportSyncMarkerService,
    private readonly atlassianProvider: AtlassianImportProvider,
  ) {}

  private assertAdmin(req?: RequestWithUser): void {
    const u = getUserFromRequest(req || ({} as RequestWithUser));

    if (u.isApiKeyAuth) {
      return;
    }

    if (!isAdministrativeRole(u.userRole)) {
      throw new ForbiddenException('Admin only');
    }
  }

  @Get('connections')
  async listConnections(
    @Req() req: RequestWithUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<AtlassianSiteConnectionResponseDto[]> {
    this.assertAdmin(req);

    return await this.connections.findAll(boundedPageLimit(limit, 10), boundedPageOffset(offset), search);
  }

  @Get('connections/:id')
  async getConnection(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<AtlassianSiteConnectionResponseDto> {
    this.assertAdmin(req);

    return await this.connections.findOne(id);
  }

  @Post('connections')
  @HttpCode(HttpStatus.CREATED)
  async createConnection(
    @Body() dto: CreateAtlassianSiteConnectionDto,
    @Req() req: RequestWithUser,
  ): Promise<AtlassianSiteConnectionResponseDto> {
    this.assertAdmin(req);

    return await this.connections.create(dto);
  }

  @Put('connections/:id')
  async updateConnection(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateAtlassianSiteConnectionDto,
    @Req() req: RequestWithUser,
  ): Promise<AtlassianSiteConnectionResponseDto> {
    this.assertAdmin(req);

    return await this.connections.update(id, dto);
  }

  @Delete('connections/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteConnection(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.assertAdmin(req);

    await this.connections.delete(id);
  }

  @Post('connections/:id/test')
  @Throttle(CONTEXT_IMPORT_THROTTLE)
  async testConnection(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<AtlassianConnectionTestResultDto> {
    this.assertAdmin(req);
    await this.connections.findOne(id);

    const result = await this.atlassianProvider.testConnection(id);

    return await this.connections.recordTestResult(id, result);
  }

  @Get('configs')
  async listConfigs(
    @Req() req: RequestWithUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<ExternalImportConfigResponseDto[]> {
    this.assertAdmin(req);

    return await this.configs.findAll(boundedPageLimit(limit, 10), boundedPageOffset(offset), search);
  }

  @Get('configs/:id')
  async getConfig(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<ExternalImportConfigResponseDto> {
    this.assertAdmin(req);

    return await this.configs.findOne(id);
  }

  @Post('configs')
  @HttpCode(HttpStatus.CREATED)
  async createConfig(
    @Body() dto: CreateExternalImportConfigDto,
    @Req() req: RequestWithUser,
  ): Promise<ExternalImportConfigResponseDto> {
    this.assertAdmin(req);

    return await this.configs.create(dto);
  }

  @Put('configs/:id')
  async updateConfig(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateExternalImportConfigDto,
    @Req() req: RequestWithUser,
  ): Promise<ExternalImportConfigResponseDto> {
    this.assertAdmin(req);

    return await this.configs.update(id, dto);
  }

  @Delete('configs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteConfig(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.assertAdmin(req);

    await this.configs.delete(id);
  }

  @Post('configs/:id/run')
  @Throttle(CONTEXT_IMPORT_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async runConfig(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.assertAdmin(req);
    await this.orchestrator.runConfigById(id);
  }

  @Delete('configs/:id/markers')
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearMarkers(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    this.assertAdmin(req);
    await this.markers.deleteAllForConfig(id);
  }
}
