import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import {
  AppInstallationAdminQueryDto,
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
} from '../dto/app-installation-requests.dto';
import type { AppInstallationDto, AppOperationDto } from '../dto/app-installation.dto';
import type { AppStoreAppDto, AppStoreTemplateDto } from '../dto/app-store-catalog.dto';
import {
  AppStoreRepositoryChangeDto,
  AppStoreRepositoryCreateDto,
  type AppStoreRepositoryDto,
} from '../dto/app-store-repositories.dto';
import {
  AppStoreWebEntryUpdateDto,
  type AppStoreSwarmOverviewDto,
  type AppStoreSwarmPreviewDto,
} from '../dto/app-store-swarm.dto';
import { AppStoreCatalogService } from '../services/catalog/app-store-catalog.service';
import { AppStoreRepositoriesService } from '../services/catalog/app-store-repositories.service';
import { AppStoreServiceQueriesService } from '../services/servers/app-store-service-queries.service';
import { AppStoreSwarmInstallationsService } from '../services/swarms/app-store-swarm-installations.service';
import { AppStoreSwarmQueriesService } from '../services/swarms/app-store-swarm-queries.service';
import { AppStoreWebEntryMovesService } from '../services/swarms/app-store-web-entry-moves.service';
import type { RepositorySyncResult } from '../types/app-store-catalog.types';
import { adminActor, assertAppName, assertVersion } from '../utils/app-store-requests.utils';

/**
 * Administration of the store (`applications:admin`): template repositories (the default one follows the settings;
 * admins add, change, sync and remove others), the full catalog with policy findings, and every installation.
 */
@Controller('admin/billing/contributor/addon/application-store')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminApplicationStoreController {
  constructor(
    private readonly repositories: AppStoreRepositoriesService,
    private readonly catalog: AppStoreCatalogService,
    private readonly queries: AppStoreServiceQueriesService,
    private readonly swarmInstallations: AppStoreSwarmInstallationsService,
    private readonly swarmQueries: AppStoreSwarmQueriesService,
    private readonly entryMoves: AppStoreWebEntryMovesService,
  ) {}

  @Get('repositories')
  @RequireScopes('applications:admin')
  async listRepositories(@Req() req?: RequestWithUser): Promise<AppStoreRepositoryDto[]> {
    adminActor(req);

    return await this.repositories.list();
  }

  @Post('repositories')
  @RequireScopes('applications:admin')
  async createRepository(
    @Body() dto: AppStoreRepositoryCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreRepositoryDto> {
    adminActor(req);

    return await this.repositories.create(dto);
  }

  /** The default repository's URL and ref follow the settings; only its keys (when not set there) and state change here. */
  @Put('repositories/:repositoryId')
  @RequireScopes('applications:admin')
  async changeRepository(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Body() dto: AppStoreRepositoryChangeDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreRepositoryDto> {
    adminActor(req);

    return await this.repositories.change(repositoryId, dto);
  }

  @Delete('repositories/:repositoryId')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRepository(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    adminActor(req);

    await this.repositories.delete(repositoryId);
  }

  @Post('repositories/:repositoryId/sync')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async syncRepository(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<RepositorySyncResult> {
    adminActor(req);

    return await this.repositories.fetch(repositoryId);
  }

  /** Every app, system apps (ingress) included. */
  @Get('catalog')
  @RequireScopes('applications:admin')
  async listApps(@Req() req?: RequestWithUser): Promise<AppStoreAppDto[]> {
    adminActor(req);

    return await this.catalog.listApps({ includeSystem: true });
  }

  @Get('catalog/:repositoryId/:app/icon')
  @RequireScopes('applications:admin')
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
  @Header('X-Content-Type-Options', 'nosniff')
  async getIcon(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Param('app') app: string,
    @Req() req?: RequestWithUser,
  ): Promise<string> {
    adminActor(req);

    return await this.catalog.icon(repositoryId, assertAppName(app));
  }

  /** One version with its policy findings. */
  @Get('catalog/:repositoryId/:app/versions/:version')
  @RequireScopes('applications:admin')
  async getTemplate(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Param('app') app: string,
    @Param('version') version: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreTemplateDto> {
    adminActor(req);

    return await this.catalog.getTemplate(repositoryId, assertAppName(app), assertVersion(version), {
      includeLint: true,
    });
  }

  @Get('installations')
  @RequireScopes('applications:admin')
  async listInstallations(
    @Query() query: AppInstallationAdminQueryDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto[]> {
    adminActor(req);

    // Tenant-scoped like the unfiltered list: a customer of another tenant yields nothing.
    return await this.queries.listAll(query.userId ? { userId: query.userId } : {});
  }

  /** Applications of the swarm, its add-ons and the server that receives its web addresses. */
  @Get('swarms/:swarmId')
  @RequireScopes('applications:admin')
  async swarmOverview(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.swarmQueries.overview(swarmId, adminActor(req));
  }

  /** Chooses the server that receives the web addresses of the swarm. */
  @Put('swarms/:swarmId/web-entry')
  @RequireScopes('applications:admin')
  async setSwarmWebEntry(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppStoreWebEntryUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.entryMoves.setWebEntry(swarmId, dto, adminActor(req));
  }

  /** The stack and the local data an installation would have (nothing is installed). */
  @Post('swarms/:swarmId/installations/preview')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async previewInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmPreviewDto> {
    return await this.swarmInstallations.preview(swarmId, dto, adminActor(req));
  }

  /** Installs an application (queued; waits for a swarm that has not started yet). */
  @Post('swarms/:swarmId/installations')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async installInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.create(swarmId, dto, adminActor(req));
  }

  /** One application of the swarm. */
  @Get('swarms/:swarmId/installations/:installationId')
  @RequireScopes('applications:admin')
  async getInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmQueries.get(swarmId, installationId, adminActor(req));
  }

  /** Values and outputs including secrets (generated passwords). */
  @Post('swarms/:swarmId/installations/:installationId/reveal')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async revealInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmQueries.get(swarmId, installationId, adminActor(req), { reveal: true });
  }

  /** Recent changes of the application. */
  @Get('swarms/:swarmId/installations/:installationId/operations')
  @RequireScopes('applications:admin')
  async operationsInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppOperationDto[]> {
    return await this.swarmQueries.operations(swarmId, installationId, adminActor(req));
  }

  /** Changes settings and deploys the stack again. */
  @Put('swarms/:swarmId/installations/:installationId')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async changeInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationChangeDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.change(swarmId, installationId, dto, adminActor(req));
  }

  /** Updates to a newer template version (the previous one comes back when it fails). */
  @Post('swarms/:swarmId/installations/:installationId/update')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async updateInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.update(swarmId, installationId, dto, adminActor(req));
  }

  /** Starts new containers (also repeats a failed installation). */
  @Post('swarms/:swarmId/installations/:installationId/redeploy')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async redeployInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.redeploy(swarmId, installationId, adminActor(req));
  }

  /** Removes the application (data kept unless `deleteData` with the typed name). */
  @Post('swarms/:swarmId/installations/:installationId/remove')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async removeFromSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationRemoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.remove(swarmId, installationId, dto, adminActor(req));
  }
}
