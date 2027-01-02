import {
  areTenantsNumbersShared,
  getTenantIdOrDefault,
  SHARED_NUMBER_SCOPE,
} from '@forepath/shared/backend/util-http-context';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export function getRequiredTenantId(): string {
  return getTenantIdOrDefault();
}

/** Whose numbers count together: those of all tenants, or only those of the current one. */
export function resolveNumberScopeKey(): string {
  return areTenantsNumbersShared() ? SHARED_NUMBER_SCOPE : getRequiredTenantId();
}

export function applyUserTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  userAlias = 'user',
): SelectQueryBuilder<T> {
  return qb.andWhere(`${userAlias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}

export function applyServiceTypeTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias = 'st',
): SelectQueryBuilder<T> {
  return qb.andWhere(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}

/** Filter service plans by their own tenant_id (supports plans with no service type). */
export function applyServicePlanTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias = 'plan',
): SelectQueryBuilder<T> {
  return qb.andWhere(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}

export function applyPromotionTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias = 'promotion',
): SelectQueryBuilder<T> {
  return qb.andWhere(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}

export function applySupplierTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias = 'supplier',
): SelectQueryBuilder<T> {
  return qb.andWhere(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}

export function applyProjectTenantFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  projectAlias = 'project',
  userAlias = 'user',
): SelectQueryBuilder<T> {
  return qb
    .innerJoin('users', userAlias, `${userAlias}.id = ${projectAlias}.user_id`)
    .andWhere(`${userAlias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });
}
