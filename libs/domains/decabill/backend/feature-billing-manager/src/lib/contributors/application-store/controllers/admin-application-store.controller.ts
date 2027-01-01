import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';

import { appStoreAllowInsecureSources } from '../constants/application-store.settings';
import {
  AppInstallationAdminQueryDto,
  AppInstallationChangeDto,
  AppInstallationCreateDto,
  AppInstallationRemoveDto,
  AppInstallationUpdateDto,
  AppStoreRepositoryChangeDto,
  AppStoreRepositoryCreateDto,
  AppStoreWebEntryUpdateDto,
  type AppInstallationDto,
  type AppOperationDto,
  type AppStoreAppDto,
  type AppStoreSwarmOverviewDto,
  type AppStoreSwarmPreviewDto,
  type AppStoreRepositoryDto,
  type AppStoreTemplateDto,
} from '../dto/application-store.dto';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreRepositoriesRepository } from '../repositories/app-store-repositories.repository';
import { AppStoreCatalogService } from '../services/app-store-catalog.service';
import { AppStoreInstallationsService } from '../services/app-store-installations.service';
import { AppStoreSwarmInstallationsService } from '../services/app-store-swarm-installations.service';
import { AppStoreSyncService, type RepositorySyncResult } from '../services/app-store-sync.service';
import { parseTrustedKeys } from '../utils/app-store-signature.utils';
import { parseRepositoryUrl } from '../utils/app-store-source.utils';

import { adminActor, assertAppName, assertVersion } from './app-store-controller.utils';

/**
 * Administration of the store (`applications:admin`): template repositories (the default one follows the settings;
 * admins add, change, sync and remove others), the full catalog with policy findings, and every installation.
 */
@Controller('admin/billing/contributor/addon/application-store')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminApplicationStoreController {
  constructor(
    private readonly repositories: AppStoreRepositoriesRepository,
    private readonly installationsRepository: AppStoreInstallationsRepository,
    private readonly sync: AppStoreSyncService,
    private readonly catalog: AppStoreCatalogService,
    private readonly installations: AppStoreInstallationsService,
    private readonly swarmInstallations: AppStoreSwarmInstallationsService,
  ) {}

  @Get('repositories')
  @RequireScopes('applications:admin')
  async listRepositories(@Req() req?: RequestWithUser): Promise<AppStoreRepositoryDto[]> {
    adminActor(req);
    await this.sync.ensureDefaultRepository();

    return await Promise.all((await this.repositories.findAll()).map((row) => this.catalog.toRepositoryDto(row)));
  }

  @Post('repositories')
  @RequireScopes('applications:admin')
  async createRepository(
    @Body() dto: AppStoreRepositoryCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreRepositoryDto> {
    adminActor(req);
    this.assertSource(dto.url, dto.publicKeys);

    if (await this.repositories.findByName(dto.name))
      throw new ConflictException(`A repository named ${dto.name} exists`);

    const row = await this.repositories.create({
      name: dto.name,
      url: dto.url.trim(),
      ref: dto.ref.trim(),
      publicKeys: dto.publicKeys.trim(),
      trusted: false,
      isDefault: false,
      enabled: dto.enabled ?? true,
      publicListing: dto.publicListing ?? false,
      publicApps: dto.publicApps ?? null,
      status: 'pending',
    });

    return await this.catalog.toRepositoryDto(row);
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

    const row = await this.repositories.findById(repositoryId);

    if (!row) throw new NotFoundException('Repository not found');

    if (row.isDefault && (dto.url !== undefined || dto.ref !== undefined)) {
      throw new BadRequestException('The default repository is configured in the settings (Application Store)');
    }

    const source = sourceOf(row);

    if (dto.url !== undefined) row.url = dto.url.trim();

    if (dto.ref !== undefined) row.ref = dto.ref.trim();

    if (dto.publicKeys !== undefined) row.publicKeys = dto.publicKeys.trim();

    if (dto.enabled !== undefined) row.enabled = dto.enabled;

    if (dto.publicListing !== undefined) row.publicListing = dto.publicListing;

    if (dto.publicApps !== undefined) row.publicApps = dto.publicApps;

    this.assertSource(row.url, this.sync.effectiveKeys(row), { allowEmptyKeys: row.isDefault });

    // A verified repository stays verified when only its public listing changes.
    if (row.status !== 'ok' || sourceOf(row) !== source) row.status = row.enabled ? 'pending' : 'disabled';

    return await this.catalog.toRepositoryDto(await this.repositories.save(row));
  }

  @Delete('repositories/:repositoryId')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRepository(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    adminActor(req);

    const row = await this.repositories.findById(repositoryId);

    if (!row) throw new NotFoundException('Repository not found');

    if (row.isDefault) throw new BadRequestException('The default repository can only be disabled');

    const used = (await this.installationsRepository.findAll(5000)).find(
      (installation) => installation.repositoryId === row.id,
    );

    if (used) throw new ConflictException(`${used.name} was installed from this repository: remove it first`);

    await this.repositories.delete(row.id);
  }

  @Post('repositories/:repositoryId/sync')
  @RequireScopes('applications:admin')
  @HttpCode(HttpStatus.OK)
  async syncRepository(
    @Param('repositoryId', new ParseUUIDPipe({ version: '4' })) repositoryId: string,
    @Req() req?: RequestWithUser,
  ): Promise<RepositorySyncResult> {
    adminActor(req);

    if (!(await this.repositories.findById(repositoryId))) throw new NotFoundException('Repository not found');

    return await this.sync.sync(repositoryId);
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
    return await this.installations.listAll(query.userId ? { userId: query.userId } : {});
  }

  // ---- applications in swarms ----

  /** Applications of the swarm, its add-ons and the server that receives its web addresses. */
  @Get('swarms/:swarmId')
  @RequireScopes('applications:admin')
  async swarmOverview(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.swarmInstallations.overview(swarmId, adminActor(req));
  }

  /** Chooses the server that receives the web addresses of the swarm. */
  @Put('swarms/:swarmId/web-entry')
  @RequireScopes('applications:admin')
  async setSwarmWebEntry(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Body() dto: AppStoreWebEntryUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<AppStoreSwarmOverviewDto> {
    return await this.swarmInstallations.setWebEntry(swarmId, dto, adminActor(req));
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
    return await this.swarmInstallations.get(swarmId, installationId, adminActor(req));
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
    return await this.swarmInstallations.get(swarmId, installationId, adminActor(req), { reveal: true });
  }

  /** Recent changes of the application. */
  @Get('swarms/:swarmId/installations/:installationId/operations')
  @RequireScopes('applications:admin')
  async operationsInSwarm(
    @Param('swarmId', new ParseUUIDPipe({ version: '4' })) swarmId: string,
    @Param('installationId', new ParseUUIDPipe({ version: '4' })) installationId: string,
    @Req() req?: RequestWithUser,
  ): Promise<AppOperationDto[]> {
    return await this.swarmInstallations.operations(swarmId, installationId, adminActor(req));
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

  private assertSource(url: string, publicKeys: string, options: { allowEmptyKeys?: boolean } = {}): void {
    if (!parseRepositoryUrl(url, { allowInsecure: appStoreAllowInsecureSources() })) {
      throw new BadRequestException('The repository URL must be https or SSH (git@host:path), without credentials');
    }

    const { keys, errors } = parseTrustedKeys(publicKeys);

    if (errors.length > 0) throw new BadRequestException(errors[0]);

    if (keys.length === 0 && !options.allowEmptyKeys) {
      throw new BadRequestException('Add the Ed25519 public key (PEM) the repository index is signed with');
    }
  }
}

/** Settings that need a new fetch when they change. */
function sourceOf(row: Pick<AppStoreRepositoryEntity, 'url' | 'ref' | 'publicKeys' | 'enabled'>): string {
  return JSON.stringify([row.url, row.ref, row.publicKeys.trim(), row.enabled]);
}
