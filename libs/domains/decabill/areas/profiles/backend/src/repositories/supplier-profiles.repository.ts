import { applySupplierTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { SupplierProfileEntity } from '../entities/supplier-profile.entity';

@Injectable()
export class SupplierProfilesRepository {
  constructor(
    @InjectRepository(SupplierProfileEntity)
    private readonly repository: Repository<SupplierProfileEntity>,
  ) {}

  async findInAnyTenant(id: string, manager?: EntityManager): Promise<SupplierProfileEntity | null> {
    return await this.rows(manager).findOne({ where: { id } });
  }

  async getById(id: string, manager?: EntityManager): Promise<SupplierProfileEntity> {
    const entity = await this.rows(manager)
      .createQueryBuilder('supplier')
      .where('supplier.id = :id', { id })
      .andWhere('supplier.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Supplier profile with ID ${id} not found`);
    }

    return entity;
  }

  /** Number of supplier profiles in the current tenant. */
  async countAll(): Promise<number> {
    const qb = this.repository.createQueryBuilder('supplier');

    applySupplierTenantFilter(qb, 'supplier');

    return await qb.getCount();
  }

  async listPage(
    limit: number,
    offset: number,
    search?: string,
  ): Promise<{ items: SupplierProfileEntity[]; total: number }> {
    const qb = this.repository.createQueryBuilder('supplier').orderBy('supplier.updatedAt', 'DESC');

    applySupplierTenantFilter(qb, 'supplier');

    if (search?.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;

      qb.andWhere(
        `(LOWER(COALESCE(supplier.email, '')) LIKE :term
                  OR LOWER(COALESCE(supplier.company, '')) LIKE :term
                  OR LOWER(supplier.supplier_number) LIKE :term
                  OR LOWER(supplier.id::text) LIKE :term
                  OR LOWER(COALESCE(supplier.first_name, '')) LIKE :term
                  OR LOWER(COALESCE(supplier.last_name, '')) LIKE :term)`,
        { term },
      );
    }

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async create(dto: Partial<SupplierProfileEntity>): Promise<SupplierProfileEntity> {
    const entity = this.repository.create({
      ...dto,
      tenantId: dto.tenantId ?? getRequiredTenantId(),
    });

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<SupplierProfileEntity>): Promise<SupplierProfileEntity> {
    const entity = await this.getById(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  /** Stores the trust score snapshot of a profile the caller already loaded through a tenant-scoped read. */
  async saveTrustScoreSnapshot(
    id: string,
    snapshot: Pick<SupplierProfileEntity, 'trustScore' | 'trustLevel' | 'trustScoreUpdatedAt'>,
  ): Promise<void> {
    await this.repository.update({ id }, snapshot);
  }

  async delete(id: string): Promise<void> {
    await this.getById(id);
    await this.repository.delete(id);
  }

  private rows(manager?: EntityManager): Repository<SupplierProfileEntity> {
    return manager?.getRepository(SupplierProfileEntity) ?? this.repository;
  }
}
