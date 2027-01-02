import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { APP_STORE_WRITE_THROTTLE } from '../constants/application-store.constants';
import {
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
} from '../dto/app-installation-requests.dto';
import type { AppInstallationDto, AppInstallationPreviewDto, AppOperationDto } from '../dto/app-installation.dto';
import type { AppStoreHostOptionsDto, AppStoreServiceOverviewDto } from '../dto/app-store-service.dto';
import { AppStoreInstallationsService } from '../services/servers/app-store-installations.service';
import { AppStoreServiceQueriesService } from '../services/servers/app-store-service-queries.service';
import { customerActor } from '../utils/app-store-requests.utils';

/** The "Applications" tab of the caller's own service (`applications:read`; changes `applications:write`). */
@SignedIn()
@Controller('subscriptions/:subscriptionId/items/:itemId/application-store')
export class ApplicationStoreServiceController {
  constructor(
    private readonly installations: AppStoreInstallationsService,
    private readonly queries: AppStoreServiceQueriesService,
  ) {}

  /** Installations of the service, active optional modules and the service hostname. */
  @Get()
  @RequireScopes('applications:read')
  async overview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreServiceOverviewDto> {
    return await this.queries.overview(subscriptionId, itemId, customerActor(req));
  }

  /** Addresses and Docker networks of the server that installations can bind to (read live from the server). */
  @Get('host-options')
  @RequireScopes('applications:read')
  async hostOptions(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreHostOptionsDto> {
    return await this.queries.hostOptionsOf(subscriptionId, itemId, customerActor(req));
  }

  /** Installs an application (queued; the tab follows its status). */
  @Post('installations')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async create(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.create(subscriptionId, itemId, dto, customerActor(req));
  }

  /** Advanced mode: the rendered compose file and `.env` of a detached project (nothing is installed). */
  @Post('installations/preview')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async preview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationPreviewDto> {
    return await this.installations.preview(subscriptionId, itemId, dto, customerActor(req));
  }

  @Get('installations/:installationId')
  @RequireScopes('applications:read')
  async get(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.queries.get(subscriptionId, itemId, installationId, customerActor(req));
  }

  /** Values and outputs including secrets (generated passwords). */
  @Post('installations/:installationId/reveal')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.OK)
  async reveal(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.queries.get(subscriptionId, itemId, installationId, customerActor(req), { reveal: true });
  }

  @Get('installations/:installationId/operations')
  @RequireScopes('applications:read')
  async operations(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppOperationDto[]> {
    return await this.queries.operations(subscriptionId, itemId, installationId, customerActor(req));
  }

  /** Changes settings (values, ports, hostnames, dependencies, networks, regenerated secrets) and redeploys. */
  @Put('installations/:installationId')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async change(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationChangeDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.change(subscriptionId, itemId, installationId, dto, customerActor(req));
  }

  /** Updates to a newer template version (automatic rollback on failure). */
  @Post('installations/:installationId/update')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async update(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.update(subscriptionId, itemId, installationId, dto.version, customerActor(req));
  }

  /** Pulls the images and recreates the containers (also retries a failed install). */
  @Post('installations/:installationId/redeploy')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async redeploy(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.redeploy(subscriptionId, itemId, installationId, customerActor(req));
  }

  /** Removes the application (data kept unless `deleteData` with the typed name). */
  @Post('installations/:installationId/remove')
  @RequireScopes('applications:write')
  @Throttle(APP_STORE_WRITE_THROTTLE)
  @HttpCode(HttpStatus.ACCEPTED)
  async remove(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationRemoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.remove(subscriptionId, itemId, installationId, dto, customerActor(req));
  }
}
