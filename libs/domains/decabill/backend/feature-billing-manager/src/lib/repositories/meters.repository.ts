import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { MeterEntity } from '../entities/meter.entity';
import { METERS_SEARCH } from '../search/metering/metering-search.constants';

@Injectable()
export class MetersRepository {
  constructor(
    @InjectRepository(MeterEntity)
    private readonly repository: Repository<MeterEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  async findByIdOrThrow(id: string): Promise<MeterEntity> {
    const entity = await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });

    if (!entity) {
      throw new NotFoundException(`Meter with ID ${id} not found`);
    }

    return entity;
  }

  async findById(id: string): Promise<MeterEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: string[]): Promise<MeterEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    return await this.repository.find({
      where: { id: In(ids), tenantId: getRequiredTenantId() },
    });
  }

  async findByKey(key: string): Promise<MeterEntity | null> {
    return await this.repository.findOne({ where: { key, tenantId: getRequiredTenantId() } });
  }

  async findAll(limit = 10, offset = 0, search?: string): Promise<MeterEntity[]> {
    if (search?.trim() && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('meters', search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        return hydrated.items;
      }
    }

    const qb = this.repository
      .createQueryBuilder('meter')
      .where('meter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('meter.createdAt', 'DESC')
      .take(limit)
      .skip(offset);

    if (search?.trim()) {
      filterBySearchText(qb, METERS_SEARCH, 'meter', search);
    }

    return await qb.getMany();
  }

  async findActive(limit = 100, offset = 0): Promise<MeterEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), isActive: true },
      take: limit,
      skip: offset,
      order: { name: 'ASC' },
    });
  }

  async create(dto: Partial<MeterEntity>): Promise<MeterEntity> {
    const { tenantId: _ignoredTenantId, ...rest } = dto;
    const entity = this.repository.create({
      ...rest,
      tenantId: getRequiredTenantId(),
    });

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<MeterEntity>): Promise<MeterEntity> {
    const entity = await this.findByIdOrThrow(id);
    const { tenantId: _ignoredTenantId, ...safeDto } = dto;

    Object.assign(entity, safeDto);

    return await this.repository.save(entity);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
