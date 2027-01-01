import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ScriptEntity } from '../entities/script.entity';
import { hydrateEntitiesBySearchIds } from '../search/billing-search-hydrate.util';
import { applyBillingSearchIlike } from '../search/billing-search-ilike.util';
import { BillingSearchIndexService } from '../search/billing-search-index.service';

@Injectable()
export class ScriptsRepository {
  constructor(
    @InjectRepository(ScriptEntity)
    private readonly repository: Repository<ScriptEntity>,
    @Optional() private readonly billingSearchIndexService?: BillingSearchIndexService,
  ) {}

  async findByIdOrThrow(id: string): Promise<ScriptEntity> {
    const entity = await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!entity) {
      throw new NotFoundException(`script with ID ${id} not found`);
    }

    return entity;
  }

  async findById(id: string): Promise<ScriptEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** scripts of the tenant that list `addonId` as a child addon. */
  async findParentsOfChildAddon(addonId: string): Promise<ScriptEntity[]> {
    return await this.repository
      .createQueryBuilder('config')
      .where('config.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('config.child_addon_ids @> CAST(:needle AS jsonb)', { needle: JSON.stringify([addonId]) })
      .getMany();
  }

  /** Rows of the tenant backed by an integrated stack (provisioning mode `module`). */
  async findByModuleKey(moduleKey: string): Promise<ScriptEntity[]> {
    return await this.repository.find({
      where: { moduleKey, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  /** Integrated scripts of the tenant (one per integrated stack). */
  async findIntegrated(): Promise<ScriptEntity[]> {
    return await this.repository.find({
      where: { isIntegrated: true, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByKey(key: string): Promise<ScriptEntity | null> {
    return await this.repository.findOne({ where: { key, tenantId: getRequiredTenantId() } });
  }

  async findAll(limit = 10, offset = 0, search?: string): Promise<ScriptEntity[]> {
    if (search?.trim() && this.billingSearchIndexService) {
      const lookup = await this.billingSearchIndexService.searchIds('scripts', search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
      });
      const hydrated = await hydrateEntitiesBySearchIds(this.repository, lookup);

      if (hydrated) {
        return hydrated.items;
      }
    }

    const qb = this.repository
      .createQueryBuilder('config')
      .where('config.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('config.createdAt', 'DESC')
      .take(limit)
      .skip(offset);

    if (search?.trim()) {
      applyBillingSearchIlike(qb, 'scripts', 'config', search);
    }

    return await qb.getMany();
  }

  async create(dto: Partial<ScriptEntity>): Promise<ScriptEntity> {
    const { tenantId: _ignoredTenantId, ...rest } = dto;
    const entity = this.repository.create({
      ...rest,
      tenantId: getRequiredTenantId(),
    });

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<ScriptEntity>): Promise<ScriptEntity> {
    const entity = await this.findByIdOrThrow(id);
    const { tenantId: _ignoredTenantId, ...safeDto } = dto;

    Object.assign(entity, safeDto);

    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    const entity = await this.findByIdOrThrow(id);

    await this.repository.remove(entity);
  }
}
