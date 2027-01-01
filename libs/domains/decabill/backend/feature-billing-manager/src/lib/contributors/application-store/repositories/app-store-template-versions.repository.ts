import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';

/** Verified template versions of the current tenant. */
@Injectable()
export class AppStoreTemplateVersionsRepository {
  constructor(
    @InjectRepository(AppStoreTemplateVersionEntity)
    private readonly repository: Repository<AppStoreTemplateVersionEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /** Light listing (no files). */
  async findSummaries(
    repositoryIds: string[],
  ): Promise<
    Array<
      Pick<
        AppStoreTemplateVersionEntity,
        'id' | 'repositoryId' | 'app' | 'version' | 'installable' | 'lint' | 'manifest'
      >
    >
  > {
    if (repositoryIds.length === 0) return [];

    return await this.repository
      .createQueryBuilder('version')
      .select([
        'version.id',
        'version.repositoryId',
        'version.app',
        'version.version',
        'version.installable',
        'version.lint',
        'version.manifest',
      ])
      .where('version.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('version.repository_id IN (:...repositoryIds)', { repositoryIds })
      .getMany();
  }

  async find(repositoryId: string, app: string, version: string): Promise<AppStoreTemplateVersionEntity | null> {
    return await this.repository.findOne({
      where: { repositoryId, app, version, tenantId: getRequiredTenantId() },
    });
  }

  async findIcon(repositoryId: string, app: string): Promise<string | null> {
    const row = await this.repository
      .createQueryBuilder('version')
      .select(['version.iconSvg'])
      .where('version.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('version.repository_id = :repositoryId', { repositoryId })
      .andWhere('version.app = :app', { app })
      .andWhere('version.icon_svg IS NOT NULL')
      .orderBy('version.created_at', 'DESC')
      .getOne();

    return row?.iconSvg ?? null;
  }

  /** Newest icon of every app, keyed by `<repository id>/<app>`. */
  async findIcons(repositoryIds: string[]): Promise<Map<string, string>> {
    if (repositoryIds.length === 0) return new Map();

    const rows = await this.repository
      .createQueryBuilder('version')
      .select(['version.id', 'version.repositoryId', 'version.app', 'version.iconSvg'])
      .where('version.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('version.repository_id IN (:...repositoryIds)', { repositoryIds })
      .andWhere('version.icon_svg IS NOT NULL')
      .orderBy('version.created_at', 'ASC')
      .getMany();

    return new Map(rows.map((row) => [`${row.repositoryId}/${row.app}`, row.iconSvg as string]));
  }

  /** Replaces every version of a repository in one transaction (a sync is all or nothing). */
  async replaceAll(
    repositoryId: string,
    rows: Array<Omit<AppStoreTemplateVersionEntity, 'id' | 'tenantId' | 'repositoryId' | 'createdAt' | 'repository'>>,
  ): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(AppStoreTemplateVersionEntity, { repositoryId, tenantId });

      for (const row of rows) {
        await manager.save(manager.create(AppStoreTemplateVersionEntity, { ...row, repositoryId, tenantId }));
      }
    });
  }
}
