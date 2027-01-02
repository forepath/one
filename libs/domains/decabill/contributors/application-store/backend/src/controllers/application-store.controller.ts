import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { Public, RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import {
  Body,
  Controller,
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
import { Throttle } from '@nestjs/throttler';

import { APP_STORE_WRITE_THROTTLE, PUBLIC_APPS_THROTTLE } from '../constants/application-store.constants';
import {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
} from '../dto/app-installation-requests.dto';
import type { AppInstallationDto, AppOperationDto } from '../dto/app-installation.dto';
import type { AppStoreAppDto, AppStoreTemplateDto, PublicApplicationDto } from '../dto/app-store-catalog.dto';
import type { AppStoreServiceTargetDto } from '../dto/app-store-service.dto';
import {
  type AppStoreSwarmOverviewDto,
  type AppStoreSwarmPreviewDto,
  type AppStoreSwarmTargetDto,
  AppStoreWebEntryUpdateDto,
} from '../dto/app-store-swarm.dto';
import { AppStoreCatalogService } from '../services/catalog/app-store-catalog.service';
import { AppStoreServiceQueriesService } from '../services/servers/app-store-service-queries.service';
import { AppStoreSwarmInstallationsService } from '../services/swarms/app-store-swarm-installations.service';
import { AppStoreSwarmQueriesService } from '../services/swarms/app-store-swarm-queries.service';
import { AppStoreWebEntryMovesService } from '../services/swarms/app-store-web-entry-moves.service';
import { assertAppName, assertVersion, customerActor, templateQuery } from '../utils/app-store-requests.utils';

/**
 * The store for customers: catalog, install targets, the customer's installations and those in the customer's swarms
 * (`applications:read`; changes `applications:write`). Contributor modules own fixed controller paths, so everything
 * without a service lives here.
 */
@SignedIn()
@Controller('contributor/addon/application-store')
export class ApplicationStoreController {
  constructor(
    private readonly catalog: AppStoreCatalogService,
    private readonly queries: AppStoreServiceQueriesService,
    private readonly swarmInstallations: AppStoreSwarmInstallationsService,
    private readonly swarmQueries: AppStoreSwarmQueriesService,
    private readonly entryMoves: AppStoreWebEntryMovesService,
  ) {}

  /**
   * Apps the tenant lists publicly, for websites (no sign-in). The official repository by default, others once an administrator
   * switches them on.
   * Contributor modules own fixed controller paths, so the public list lives here instead of under `public/`.
   */
  @Get('public-apps')
  @Public({
    reason: 'The website shows the applications',
    protectedBy: 'only published applications, and request limit',
  })
  @Throttle(PUBLIC_APPS_THROTTLE)
  @Header('Cache-Control', 'public, max-age=300')
  @Header('Vary', 'X-Tenant, Origin')
  async listPublicApps(): Promise<PublicApplicationDto[]> {
    return await this.catalog.listPublicApps();
  }

  @Get('catalog')
  @RequireScopes('applications:read')
  async listApps(@Req() req?: RequestWithUser): Promise<AppStoreAppDto[]> {
    customerActor(req);

    return await this.catalog.listApps();
  }

  @Get('catalog/:repositoryId/:app')
  @RequireScopes('applications:read')
  async getApp(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Param('app') app: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreAppDto> {
    customerActor(req);

    return await this.catalog.getApp(repositoryId, assertAppName(app));
  }

  @Get('catalog/:repositoryId/:app/icon')
  @RequireScopes('applications:read')
  @Header('Content-Type', 'image/svg+xml; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=3600')
  async getIcon(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Param('app') app: string,
    @Req() req?: RequestWithUser,
  ): Promise<string> {
    customerActor(req);

    return await this.catalog.icon(repositoryId, assertAppName(app));
  }

  @Get('catalog/:repositoryId/:app/versions/:version')
  @RequireScopes('applications:read')
  async getTemplate(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Param('app') app: string,
    @Param('version') version: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreTemplateDto> {
    customerActor(req);

    return await this.catalog.getTemplate(repositoryId, assertAppName(app), assertVersion(version));
  }

  /** Services of the caller with the store active (compatibility with a template version when given). */
  @Get('targets')
  @RequireScopes('applications:read')
  async targets(
    @Query('repositoryId') repositoryId?: string,
    @Query('app') app?: string,
    @Query('version') version?: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreServiceTargetDto[]> {
    const actor = customerActor(req);

    return await this.queries.targets(actor.userId, templateQuery(repositoryId, app, version));
  }

  /** Swarms of the caller (compatibility with a template version when given). */
  @Get('swarm-targets')
  @RequireScopes('applications:read')
  async swarmTargets(
    @Query('repositoryId') repositoryId?: string,
    @Query('app') app?: string,
    @Query('version') version?: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmTargetDto[]> {
    return await this.swarmQueries.targets(customerActor(req).userId, templateQuery(repositoryId, app, version));
  }

  @Get('installations')
  @RequireScopes('applications:read')
  async listInstallations(@Req() req?: RequestWithUser): Promise<AppInstallationDto[]> {
    return await this.queries.listForUser(customerActor(req).userId);
  }

  // ---- applications in the swarms of the caller ----

  /** Applications of the swarm, its add-ons and the server that receives its web addresses. */
  @Get('swarms/:swarmId')
  @RequireScopes('applications:read')
  async swarmOverview(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.swarmQueries.overview(swarmId, customerActor(req));
  }

  /** Chooses the server that receives the web addresses of the swarm. */
  @Put('swarms/:swarmId/web-entry')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  async setSwarmWebEntry(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppStoreWebEntryUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.entryMoves.setWebEntry(swarmId, dto, customerActor(req));
  }

  /** The stack and the local data an installation would have (nothing is installed). */
  @Post('swarms/:swarmId/installations/preview')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async previewInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmPreviewDto> {
    return await this.swarmInstallations.preview(swarmId, dto, customerActor(req));
  }

  /** Installs an application (queued; waits for a swarm that has not started yet). */
  @Post('swarms/:swarmId/installations')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async installInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.create(swarmId, dto, customerActor(req));
  }

  /** One application of the swarm. */
  @Get('swarms/:swarmId/installations/:installationId')
  @RequireScopes('applications:read')
  async getInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmQueries.get(swarmId, installationId, customerActor(req));
  }

  /** Values and outputs including secrets (generated passwords). */
  @Post('swarms/:swarmId/installations/:installationId/reveal')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async revealInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmQueries.get(swarmId, installationId, customerActor(req), { reveal: true });
  }

  /** Recent changes of the application. */
  @Get('swarms/:swarmId/installations/:installationId/operations')
  @RequireScopes('applications:read')
  async operationsInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppOperationDto[]> {
    return await this.swarmQueries.operations(swarmId, installationId, customerActor(req));
  }

  /** Changes settings and deploys the stack again. */
  @Put('swarms/:swarmId/installations/:installationId')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async changeInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationChangeDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.change(swarmId, installationId, dto, customerActor(req));
  }

  /** Updates to a newer template version (the previous one comes back when it fails). */
  @Post('swarms/:swarmId/installations/:installationId/update')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async updateInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.update(swarmId, installationId, dto, customerActor(req));
  }

  /** Starts new containers (also repeats a failed installation). */
  @Post('swarms/:swarmId/installations/:installationId/redeploy')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async redeployInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.redeploy(swarmId, installationId, customerActor(req));
  }

  /** Removes the application (data kept unless `deleteData` with the typed name). */
  @Post('swarms/:swarmId/installations/:installationId/remove')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async removeFromSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationRemoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.swarmInstallations.remove(swarmId, installationId, dto, customerActor(req));
  }
}
