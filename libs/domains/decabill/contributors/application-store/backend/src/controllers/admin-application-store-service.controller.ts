import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';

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
import { adminActor } from '../utils/app-store-requests.utils';

/** The "Applications" tab of every service for admins and managers (`applications:admin`). */
@Controller('admin/billing/subscriptions/:subscriptionId/items/:itemId/application-store')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminApplicationStoreServiceController {
  constructor(
    private readonly installations: AppStoreInstallationsService,
    private readonly queries: AppStoreServiceQueriesService,
  ) {}

  /** Installations of the service, active optional modules and the service hostname. */
  @Get()
  @RequireScopes('applications:admin')
  async overview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreServiceOverviewDto> {
    return await this.queries.overview(subscriptionId, itemId, adminActor(req));
  }

  /** Addresses and Docker networks of the server that installations can bind to (read live from the server). */
  @Get('host-options')
  @RequireScopes('applications:admin')
  async hostOptions(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreHostOptionsDto> {
    return await this.queries.hostOptionsOf(subscriptionId, itemId, adminActor(req));
  }

  /** Installs an application (queued; the tab follows its status). */
  @Post('installations')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async create(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.create(subscriptionId, itemId, dto, adminActor(req));
  }

  /** Advanced mode: the rendered compose file and `.env` of a detached project (nothing is installed). */
  @Post('installations/preview')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async preview(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Body() dto: AppInstallationCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationPreviewDto> {
    return await this.installations.preview(subscriptionId, itemId, dto, adminActor(req));
  }

  @Get('installations/:installationId')
  @RequireScopes('applications:admin')
  async get(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.queries.get(subscriptionId, itemId, installationId, adminActor(req));
  }

  /** Values and outputs including secrets (generated passwords). */
  @Post('installations/:installationId/reveal')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async reveal(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.queries.get(subscriptionId, itemId, installationId, adminActor(req), { reveal: true });
  }

  @Get('installations/:installationId/operations')
  @RequireScopes('applications:admin')
  async operations(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppOperationDto[]> {
    return await this.queries.operations(subscriptionId, itemId, installationId, adminActor(req));
  }

  /** Changes settings (values, ports, hostnames, dependencies, networks, regenerated secrets) and redeploys. */
  @Put('installations/:installationId')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async change(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationChangeDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.change(subscriptionId, itemId, installationId, dto, adminActor(req));
  }

  /** Updates to a newer template version (automatic rollback on failure). */
  @Post('installations/:installationId/update')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async update(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.update(subscriptionId, itemId, installationId, dto.version, adminActor(req));
  }

  /** Pulls the images and recreates the containers (also retries a failed install). */
  @Post('installations/:installationId/redeploy')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async redeploy(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.redeploy(subscriptionId, itemId, installationId, adminActor(req));
  }

  /** Removes the application (data kept unless `deleteData` with the typed name). */
  @Post('installations/:installationId/remove')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.ACCEPTED)
  async remove(
    @Param('subscriptionId', new ParseUUIDPipe({ version: '4' })) subscriptionId: string,
    @Param('itemId', new ParseUUIDPipe({ version: '4' })) itemId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Body() dto: AppInstallationRemoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppInstallationDto> {
    return await this.installations.remove(subscriptionId, itemId, installationId, dto, adminActor(req));
  }
}
