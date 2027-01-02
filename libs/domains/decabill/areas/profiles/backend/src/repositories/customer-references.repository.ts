import type { CustomerReferenceKind, CustomerReferenceValue } from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, Repository, SelectQueryBuilder, In } from 'typeorm';

import { CustomerReferenceEntity } from '../entities/customer-reference.entity';

const escapeLike = (text: string): string => text.replace(/[%_\\]/g, '\\$&');

/** The references of the current tenant. Upper and lower case of a value do not matter. */
@Injectable()
export class CustomerReferencesRepository {
  constructor(@InjectRepository(CustomerReferenceEntity) private readonly rows: Repository<CustomerReferenceEntity>) {}

  async findById(id: string, manager?: EntityManager): Promise<CustomerReferenceEntity | null> {
    return await this.rowsOf(manager).findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async getById(id: string): Promise<CustomerReferenceEntity> {
    const row = await this.findById(id);

    if (!row) throw new NotFoundException('Reference not found');

    return row;
  }

  async getOfCustomer(userId: string, id: string): Promise<CustomerReferenceEntity> {
    const row = await this.rows.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });

    if (!row) throw new NotFoundException('Reference not found');

    return row;
  }

  async findByValue(
    userId: string,
    kind: CustomerReferenceKind,
    value: string,
  ): Promise<CustomerReferenceEntity | null> {
    return await this.ofCustomer(userId)
      .andWhere('ref.kind = :kind', { kind })
      .andWhere('lower(ref.value) = lower(:value)', { value })
      .getOne();
  }

  /** The most recently changed first. */
  async listPage(
    userId: string,
    { kind, search, limit, offset }: { kind?: CustomerReferenceKind; search?: string; limit: number; offset: number },
  ): Promise<[CustomerReferenceEntity[], number]> {
    const query = this.ofCustomer(userId);

    if (kind) query.andWhere('ref.kind = :kind', { kind });

    if (search) {
      query.andWhere(`(ref.value ILIKE :search ESCAPE '\\' OR ref.label ILIKE :search ESCAPE '\\')`, {
        search: `%${escapeLike(search.slice(0, 100))}%`,
      });
    }

    return await query
      .orderBy('ref.updated_at', 'DESC')
      .addOrderBy('ref.id', 'ASC')
      .take(limit)
      .skip(offset)
      .getManyAndCount();
  }

  async listByValues(
    userId: string,
    references: readonly CustomerReferenceValue[],
    manager?: EntityManager,
  ): Promise<CustomerReferenceEntity[]> {
    if (references.length === 0) return [];

    return await this.ofCustomer(userId, manager)
      .andWhere(
        new Brackets((any) =>
          references.forEach(({ kind, value }, index) =>
            any.orWhere(`(ref.kind = :kind${index} AND lower(ref.value) = lower(:value${index}))`, {
              [`kind${index}`]: kind,
              [`value${index}`]: value,
            }),
          ),
        ),
      )
      .getMany();
  }

  async listOwners(ids: readonly string[]): Promise<{ id: string; userId: string }[]> {
    if (ids.length === 0) return [];

    return await this.rows.find({
      select: { id: true, userId: true },
      where: { id: In([...ids]), tenantId: getRequiredTenantId() },
    });
  }

  async countOfCustomer(userId: string): Promise<number> {
    return await this.rows.count({ where: { tenantId: getRequiredTenantId(), userId } });
  }

  async create(fields: Omit<Partial<CustomerReferenceEntity>, 'id' | 'tenantId'>): Promise<CustomerReferenceEntity> {
    return await this.rows.save(this.rows.create({ ...fields, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, changes: Partial<CustomerReferenceEntity>): Promise<void> {
    await this.rows.update({ id }, changes);
  }

  /** `alongside` deletes what belongs to the reference, in the same transaction. */
  async delete(id: string, alongside: (manager: EntityManager) => Promise<void>): Promise<void> {
    await this.rows.manager.transaction(async (manager) => {
      await alongside(manager);
      await manager.getRepository(CustomerReferenceEntity).delete({ id });
    });
  }

  private ofCustomer(userId: string, manager?: EntityManager): SelectQueryBuilder<CustomerReferenceEntity> {
    return this.rowsOf(manager)
      .createQueryBuilder('ref')
      .where('ref.tenant_id = :tenantId AND ref.user_id = :userId', { tenantId: getRequiredTenantId(), userId });
  }

  private rowsOf(manager?: EntityManager): Repository<CustomerReferenceEntity> {
    return manager?.getRepository(CustomerReferenceEntity) ?? this.rows;
  }
}
