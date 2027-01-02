import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { EMPLOYEE_PROFILES_SEARCH } from '../constants/employees-search.constants';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';

/** Employee profiles of the current tenant (tenant column on the profile, so former employees stay reachable). */
@Injectable()
export class EmployeeProfilesRepository {
  constructor(
    @InjectRepository(EmployeeProfileEntity)
    private readonly repository: Repository<EmployeeProfileEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  async findByUserId(userId: string, manager?: EntityManager): Promise<EmployeeProfileEntity | null> {
    return await (manager?.getRepository(EmployeeProfileEntity) ?? this.repository)
      .createQueryBuilder('profile')
      .where('profile.user_id = :userId', { userId })
      .andWhere('profile.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();
  }

  /** Profiles of several users in the current tenant (one query; name / number lookups). */
  async listByUserIds(userIds: string[]): Promise<EmployeeProfileEntity[]> {
    if (userIds.length === 0) {
      return [];
    }

    return await this.repository
      .createQueryBuilder('profile')
      .where('profile.user_id IN (:...userIds)', { userIds })
      .andWhere('profile.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getMany();
  }

  async getById(id: string): Promise<EmployeeProfileEntity> {
    const entity = await this.repository
      .createQueryBuilder('profile')
      .where('profile.id = :id', { id })
      .andWhere('profile.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Employee profile with ID ${id} not found`);
    }

    return entity;
  }

  async listPage(
    limit: number,
    offset: number,
    search?: string,
  ): Promise<{ items: EmployeeProfileEntity[]; total: number }> {
    const tenantId = getRequiredTenantId();

    if (search?.trim() && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('employee-profiles', search.trim(), {
        tenantId,
        limit,
        offset,
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        // Defense in depth: hydration loads by id only; never return another tenant's rows.
        const items = hydrated.items.filter((item) => item.tenantId === tenantId);

        return { items, total: items.length === hydrated.items.length ? hydrated.total : items.length };
      }
    }

    const qb = this.repository
      .createQueryBuilder('profile')
      // List responses never expose customData; skip hydrate/decrypt for that column.
      .select([
        'profile.id',
        'profile.tenantId',
        'profile.userId',
        'profile.employeeNumber',
        'profile.numberScope',
        'profile.firstName',
        'profile.lastName',
        'profile.addressLine1',
        'profile.addressLine2',
        'profile.postalCode',
        'profile.city',
        'profile.state',
        'profile.country',
        'profile.email',
        'profile.phone',
        // Admin list column "Internal rate" (the list is admin-only).
        'profile.hourlyCostRateNet',
        'profile.hourlyCostRateCurrency',
        'profile.trustScore',
        'profile.trustLevel',
        'profile.trustScoreUpdatedAt',
        'profile.createdAt',
        'profile.updatedAt',
      ])
      .where('profile.tenant_id = :tenantId', { tenantId })
      .orderBy('profile.updatedAt', 'DESC');

    if (search?.trim()) {
      filterBySearchText(qb, EMPLOYEE_PROFILES_SEARCH, 'profile', search);
    }

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async create(dto: Partial<EmployeeProfileEntity>): Promise<EmployeeProfileEntity> {
    const entity = this.repository.create({
      ...dto,
      tenantId: dto.tenantId ?? getRequiredTenantId(),
    });

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<EmployeeProfileEntity>): Promise<EmployeeProfileEntity> {
    const entity = await this.getById(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  /** Stores the trust score snapshot of a profile the caller already loaded through a tenant-scoped read. */
  async saveTrustScoreSnapshot(
    id: string,
    snapshot: Pick<EmployeeProfileEntity, 'trustScore' | 'trustLevel' | 'trustScoreUpdatedAt'>,
  ): Promise<void> {
    await this.repository.update({ id }, snapshot);
  }

  async delete(id: string): Promise<void> {
    await this.getById(id);
    await this.repository.delete(id);
  }
}
