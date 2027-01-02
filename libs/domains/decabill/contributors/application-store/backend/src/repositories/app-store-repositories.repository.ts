import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';

/** Template repositories of the current tenant. */
@Injectable()
export class AppStoreRepositoriesRepository {
  constructor(
    @InjectRepository(AppStoreRepositoryEntity)
    private readonly repository: Repository<AppStoreRepositoryEntity>,
  ) {}

  async listAll(): Promise<AppStoreRepositoryEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<AppStoreRepositoryEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByName(name: string): Promise<AppStoreRepositoryEntity | null> {
    return await this.repository.findOne({ where: { name, tenantId: getRequiredTenantId() } });
  }

  async findDefault(): Promise<AppStoreRepositoryEntity | null> {
    return await this.repository.findOne({ where: { isDefault: true, tenantId: getRequiredTenantId() } });
  }

  async create(data: Partial<AppStoreRepositoryEntity>): Promise<AppStoreRepositoryEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(entity: AppStoreRepositoryEntity): Promise<AppStoreRepositoryEntity> {
    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
