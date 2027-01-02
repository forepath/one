import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { filterBySearchText, loadBySearchIds, SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { CUSTOMER_PROFILES_SEARCH } from '../constants/customers-search.constants';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';

@Injectable()
export class CustomerProfilesRepository {
  constructor(
    @InjectRepository(CustomerProfileEntity)
    private readonly repository: Repository<CustomerProfileEntity>,
    @Optional() @Inject(SEARCH_INDEX) private readonly searchIndex?: SearchIndexApi,
  ) {}

  async findByUserId(userId: string, manager?: EntityManager): Promise<CustomerProfileEntity | null> {
    return await this.rows(manager)
      .createQueryBuilder('profile')
      .innerJoin('users', 'user', 'user.id = profile.user_id')
      .where('profile.user_id = :userId', { userId })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();
  }

  /** Number of customer profiles in the current tenant. */
  async countAll(): Promise<number> {
    const qb = this.repository.createQueryBuilder('profile').innerJoin('users', 'user', 'user.id = profile.user_id');

    applyUserTenantFilter(qb, 'user');

    return await qb.getCount();
  }

  /** Profiles of several users in the current tenant (one query; admin list name lookups). */
  async listByUserIds(userIds: readonly string[], manager?: EntityManager): Promise<CustomerProfileEntity[]> {
    if (userIds.length === 0) {
      return [];
    }

    return await this.rows(manager)
      .createQueryBuilder('profile')
      .innerJoin('users', 'user', 'user.id = profile.user_id')
      .where('profile.user_id IN (:...userIds)', { userIds })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getMany();
  }

  async getById(id: string, manager?: EntityManager): Promise<CustomerProfileEntity> {
    const entity = await this.rows(manager)
      .createQueryBuilder('profile')
      .innerJoin('users', 'user', 'user.id = profile.user_id')
      .where('profile.id = :id', { id })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Customer profile with ID ${id} not found`);
    }

    return entity;
  }

  async listPage(
    limit: number,
    offset: number,
    search?: string,
  ): Promise<{ items: CustomerProfileEntity[]; total: number }> {
    if (search?.trim() && this.searchIndex) {
      const lookup = await this.searchIndex.searchIds('customer-profiles', search.trim(), {
        tenantId: getRequiredTenantId(),
        limit,
        offset,
      });
      const hydrated = await loadBySearchIds(lookup, (ids) => this.repository.findBy({ id: In(ids) }));

      if (hydrated) {
        return hydrated;
      }
    }

    const qb = this.repository
      .createQueryBuilder('profile')
      .leftJoin('users', 'user', 'user.id = profile.user_id')
      // List responses never expose customData; skip hydrate/decrypt for that column.
      .select([
        'profile.id',
        'profile.userId',
        'profile.customerNumber',
        'profile.numberScope',
        'profile.firstName',
        'profile.lastName',
        'profile.company',
        'profile.customerType',
        'profile.vatId',
        'profile.vatIdValidationStatus',
        'profile.vatIdValidatedAt',
        'profile.vatIdValidationSource',
        'profile.addressLine1',
        'profile.addressLine2',
        'profile.postalCode',
        'profile.city',
        'profile.state',
        'profile.country',
        'profile.email',
        'profile.phone',
        'profile.stripeCustomerId',
        'profile.autoBillingEnabled',
        'profile.defaultPaymentMethodExternalId',
        'profile.trustScore',
        'profile.trustLevel',
        'profile.trustScoreUpdatedAt',
        'profile.createdAt',
        'profile.updatedAt',
      ])
      .orderBy('profile.updatedAt', 'DESC');

    applyUserTenantFilter(qb, 'user');

    if (search?.trim()) {
      filterBySearchText(qb, CUSTOMER_PROFILES_SEARCH, 'profile', search);
    }

    const total = await qb.getCount();
    const items = await qb.take(limit).skip(offset).getMany();

    return { items, total };
  }

  async create(dto: Partial<CustomerProfileEntity>): Promise<CustomerProfileEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async update(id: string, dto: Partial<CustomerProfileEntity>): Promise<CustomerProfileEntity> {
    const entity = await this.getById(id);

    Object.assign(entity, dto);

    return await this.repository.save(entity);
  }

  /**
   * Stores the trust score snapshot of a profile the caller already loaded through a tenant-scoped read.
   * Unlike `update`, it does not re-resolve the profile through its user, so profiles whose user was deleted
   * (still reachable via search results) do not fail.
   */
  async saveTrustScoreSnapshot(
    id: string,
    snapshot: Pick<CustomerProfileEntity, 'trustScore' | 'trustLevel' | 'trustScoreUpdatedAt'>,
  ): Promise<void> {
    await this.repository.update({ id }, snapshot);
  }

  async delete(id: string): Promise<void> {
    await this.getById(id);
    await this.repository.delete(id);
  }

  async listOwners(ids: readonly string[]): Promise<{ id: string; userId: string }[]> {
    if (ids.length === 0) return [];

    return await this.repository
      .createQueryBuilder('profile')
      .innerJoin('users', 'user', 'user.id = profile.user_id')
      .select(['profile.id', 'profile.userId'])
      .where('profile.id IN (:...ids)', { ids })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getMany();
  }

  /** Customers with a currency of their own, in any tenant: jobs in the background have none. */
  async listBillingCurrencies(
    userIds: readonly string[],
    manager?: EntityManager,
  ): Promise<{ userId: string; currency: string }[]> {
    return await (manager ?? this.repository).query(
      `SELECT user_id AS "userId", billing_currency AS currency FROM billing_customer_profiles
        WHERE user_id = ANY($1::uuid[]) AND billing_currency IS NOT NULL`,
      [userIds],
    );
  }

  /** In any tenant: orders in the background have none. An account has one profile. */
  async findOrderReferenceRule(userId: string): Promise<{ required: boolean; standing: string | null } | null> {
    const rows: { required: boolean; standing: string | null }[] = await this.repository.query(
      `SELECT order_reference_required AS required, standing_order_reference AS standing
         FROM billing_customer_profiles WHERE user_id = $1`,
      [userId],
    );

    return rows[0] ?? null;
  }

  private rows(manager?: EntityManager): Repository<CustomerProfileEntity> {
    return manager?.getRepository(CustomerProfileEntity) ?? this.repository;
  }
}
