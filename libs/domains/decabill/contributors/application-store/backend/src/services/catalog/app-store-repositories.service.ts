import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type {
  AppStoreRepositoryChangeDto,
  AppStoreRepositoryCreateDto,
  AppStoreRepositoryDto,
} from '../../dto/app-store-repositories.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreRepositoriesRepository } from '../../repositories/app-store-repositories.repository';
import type { RepositorySyncResult } from '../../types/app-store-catalog.types';
import { parseTrustedKeys } from '../../utils/app-store-signature.utils';
import { parseRepositoryUrl, sourceKeyOf } from '../../utils/app-store-source.utils';

import { AppStoreCatalogService } from './app-store-catalog.service';
import { AppStoreSyncService } from './app-store-sync.service';

/** Administration of the template repositories. */
@Injectable()
export class AppStoreRepositoriesService {
  constructor(
    private readonly repositories: AppStoreRepositoriesRepository,
    private readonly installationsRepository: AppStoreInstallationsRepository,
    private readonly sync: AppStoreSyncService,
    private readonly catalog: AppStoreCatalogService,
  ) {}

  /** The default repository exists from the first look on. */
  async list(): Promise<AppStoreRepositoryDto[]> {
    await this.sync.ensureDefaultRepository();

    return await Promise.all((await this.repositories.listAll()).map((row) => this.catalog.toRepositoryDto(row)));
  }

  async create(dto: AppStoreRepositoryCreateDto): Promise<AppStoreRepositoryDto> {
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
  async change(repositoryId: string, dto: AppStoreRepositoryChangeDto): Promise<AppStoreRepositoryDto> {
    const row = await this.repositories.findById(repositoryId);

    if (!row) throw new NotFoundException('Repository not found');

    if (row.isDefault && (dto.url !== undefined || dto.ref !== undefined)) {
      throw new BadRequestException('The default repository is configured in the settings (Application Store)');
    }

    const source = sourceKeyOf(row);

    if (dto.url !== undefined) row.url = dto.url.trim();

    if (dto.ref !== undefined) row.ref = dto.ref.trim();

    if (dto.publicKeys !== undefined) row.publicKeys = dto.publicKeys.trim();

    if (dto.enabled !== undefined) row.enabled = dto.enabled;

    if (dto.publicListing !== undefined) row.publicListing = dto.publicListing;

    if (dto.publicApps !== undefined) row.publicApps = dto.publicApps;

    this.assertSource(row.url, this.sync.effectiveKeys(row), { allowEmptyKeys: row.isDefault });

    // A verified repository stays verified when only its public listing changes.
    if (row.status !== 'ok' || sourceKeyOf(row) !== source) row.status = row.enabled ? 'pending' : 'disabled';

    return await this.catalog.toRepositoryDto(await this.repositories.save(row));
  }

  /** Refused while an application was installed from it. */
  async delete(repositoryId: string): Promise<void> {
    const row = await this.repositories.findById(repositoryId);

    if (!row) throw new NotFoundException('Repository not found');

    if (row.isDefault) throw new BadRequestException('The default repository can only be disabled');

    const used = (await this.installationsRepository.listAll(5000)).find(
      (installation) => installation.repositoryId === row.id,
    );

    if (used) throw new ConflictException(`${used.name} was installed from this repository: remove it first`);

    await this.repositories.delete(row.id);
  }

  async fetch(repositoryId: string): Promise<RepositorySyncResult> {
    if (!(await this.repositories.findById(repositoryId))) throw new NotFoundException('Repository not found');

    return await this.sync.sync(repositoryId);
  }

  private assertSource(url: string, publicKeys: string, options: { allowEmptyKeys?: boolean } = {}): void {
    if (!parseRepositoryUrl(url, { allowInsecure: APP_STORE_SETTINGS.values.allowInsecureSources })) {
      throw new BadRequestException('The repository URL must be https or SSH (git@host:path), without credentials');
    }

    const { keys, errors } = parseTrustedKeys(publicKeys);

    if (errors.length > 0) throw new BadRequestException(errors[0]);

    if (keys.length === 0 && !options.allowEmptyKeys) {
      throw new BadRequestException('Add the Ed25519 public key (PEM) the repository index is signed with');
    }
  }
}
