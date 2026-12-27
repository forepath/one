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

import type { RequestWithUser } from '../../../utils/billing-access.utils';
import { appStoreAllowInsecureSources } from '../constants/application-store.settings';
import {
  AppInstallationAdminQueryDto,
  AppStoreRepositoryChangeDto,
  AppStoreRepositoryCreateDto,
  type AppInstallationDto,
  type AppStoreAppDto,
  type AppStoreRepositoryDto,
  type AppStoreTemplateDto,
} from '../dto/application-store.dto';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreRepositoriesRepository } from '../repositories/app-store-repositories.repository';
import { AppStoreCatalogService } from '../services/app-store-catalog.service';
import { AppStoreInstallationsService } from '../services/app-store-installations.service';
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
