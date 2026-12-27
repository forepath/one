import { Public, RequireScopes } from '@forepath/identity/backend';
import { Controller, Get, Header, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import type { RequestWithUser } from '../../../utils/billing-access.utils';
import type {
  AppInstallationDto,
  AppStoreAppDto,
  AppStoreServiceTargetDto,
  AppStoreTemplateDto,
  PublicApplicationDto,
} from '../dto/application-store.dto';
import { AppStoreCatalogService } from '../services/app-store-catalog.service';
import { AppStoreInstallationsService } from '../services/app-store-installations.service';

import { assertAppName, assertUuid, assertVersion, customerActor } from './app-store-controller.utils';

/** Unauthenticated: stricter per-client limit than the global one (the list embeds the icons). */
export const PUBLIC_APPS_THROTTLE = { default: { limit: 30, ttl: 60_000 } };

/** The store for customers: catalog, install targets and the customer's installations (`applications:read`). */
@Controller('contributor/addon/application-store')
export class ApplicationStoreController {
  constructor(
    private readonly catalog: AppStoreCatalogService,
    private readonly installations: AppStoreInstallationsService,
  ) {}

  /**
   * Apps the tenant lists publicly, for websites (no sign-in). The official repository by default, others once an administrator
   * switches them on.
   * Contributor modules own fixed controller paths, so the public list lives here instead of under `public/`.
   */
  @Get('public-apps')
  @Public()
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
    const template =
      repositoryId && app && version
        ? { repositoryId: assertUuid(repositoryId), app: assertAppName(app), version: assertVersion(version) }
        : undefined;

    return await this.installations.targets(actor.userId, template);
  }

  @Get('installations')
  @RequireScopes('applications:read')
  async listInstallations(@Req() req?: RequestWithUser): Promise<AppInstallationDto[]> {
    return await this.installations.listForUser(customerActor(req).userId);
  }
}
