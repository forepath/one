import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { CUSTOMER_NAME, SHOWS_CUSTOMER } from './constants/quick-search.source.constants';
import type {
  ContributedSearchType,
  CustomerRecordsDefinition,
  QuickSearchArea,
  QuickSearchEntity,
  QuickSearchSelection,
  QuickSearchSource,
  QuickSearchSourceContext,
} from './quick-search.types';

const CUSTOMER_PROFILES = 'billing_customer_profiles';

export const from = (
  context: QuickSearchSourceContext,
  entity: QuickSearchEntity,
  alias: string,
): SelectQueryBuilder<ObjectLiteral> =>
  context.dataSource.getRepository<ObjectLiteral>(entity).createQueryBuilder(alias);

/** Records of a customer account: the caller's own, or (administration) those of the tenant's accounts. */
export function ownedBy(
  qb: SelectQueryBuilder<ObjectLiteral>,
  ownerColumn: string,
  context: QuickSearchSourceContext,
  area: QuickSearchArea,
): SelectQueryBuilder<ObjectLiteral> {
  qb.innerJoin('users', 'user', `user.id = ${ownerColumn}`);
  applyUserTenantFilter(qb, 'user');

  if (area === 'customer') return qb.andWhere(`${ownerColumn} = :ownUserId`, { ownUserId: context.userId });

  return qb.leftJoin(CUSTOMER_PROFILES, 'customer', `customer.user_id = ${ownerColumn}`);
}

export const ofTenant = (entity: QuickSearchEntity, alias: string) => (context: QuickSearchSourceContext) =>
  from(context, entity, alias).where(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });

/** The customer's and the administration's source of such records. */
export function customerRecords<TType extends string = ContributedSearchType>(
  definition: CustomerRecordsDefinition<TType>,
): QuickSearchSource<TType>[] {
  const { type, scope, entity, alias, select, columns, orderBy, page, domainNames, refine } = definition;
  const owner = `${alias}.user_id`;

  return (['customer', 'admin'] as const).map((area) => ({
    type,
    area,
    scopes: [`${scope}:${area === 'admin' ? 'admin' : 'read'}`],
    page,
    domainNames,
    scoped: (context) => {
      const qb = ofTenant(entity, alias)(context);

      if (definition.owner !== 'with-shared') ownedBy(qb, owner, context, area);
      else if (area === 'admin') qb.leftJoin(CUSTOMER_PROFILES, 'customer', `customer.user_id = ${owner}`);
      else qb.andWhere(`(${owner} = :ownUserId OR ${owner} IS NULL)`, { ownUserId: context.userId });

      refine?.(qb, area);

      return qb;
    },
    select: area === 'admin' ? { ...select, subtitle: CUSTOMER_NAME } : select,
    columns,
    orderBy,
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
  }));
}

/** Service a record belongs to (`subscription_id` and `subscription_item_id` columns). */
export const itemOf = (alias: string): Pick<QuickSearchSelection, 'parentId' | 'itemId'> => ({
  parentId: `${alias}.subscription_id`,
  itemId: `${alias}.subscription_item_id`,
});
