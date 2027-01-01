import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import type { DataSource, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import type { DocumentsRepository } from '../documents/repositories/documents.repository';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { BillingSearchEntityType } from '../search/billing-search.types';

import type { QuickSearchArea, QuickSearchType } from './quick-search.types';
import type { QuickSearchAccessRule } from './quick-search.utils';

export interface QuickSearchSourceContext {
  dataSource: DataSource;
  documents: DocumentsRepository;
  /** The caller; always set for customer sources. */
  userId?: string;
}

/** SQL expressions of the few fields a hit may show; nothing else is read. */
export interface QuickSearchSelection {
  id: string;
  title: string;
  subtitle?: string;
  number?: string;
  parentId?: string;
  itemId?: string;
  swarmId?: string;
  section?: string;
}

/**
 * One kind of record in one area. `scoped` is the authority on access: it carries the tenant, the owner and the
 * visibility rules of the list route. The search text and index hits only narrow it.
 *
 * Add-on modules contribute their kinds with `BillingAddonModule.quickSearch`: the type starts with `<module key>.`,
 * and `page` names the navigation entry the records belong to.
 */
export interface QuickSearchSource extends QuickSearchAccessRule {
  type: QuickSearchType;
  scoped: (context: QuickSearchSourceContext) => SelectQueryBuilder<ObjectLiteral>;
  select: QuickSearchSelection;
  /** SQL expressions the words are looked up in. */
  columns: readonly string[];
  /** Host names and IP addresses: looked up for words with a dot or colon only, or "com" would find every service. */
  addresses?: readonly string[];
  /** Fields of a hit that come from another kind of record; access tokens need that scope too to see them. */
  related?: { scope: string; fields: ('subtitle' | 'number' | 'parentId')[] };
  /** Newest first within equally good hits. */
  orderBy: string;
  /** Search index of the administration's lists; it only proposes ids. */
  index?: { entityType: BillingSearchEntityType; idColumn: string; fields: string[] };
  /** The feature must be switched on for the tenant. */
  feature?: 'datev';
  /** Navigation entry of a module page: records are found only while the caller has that page. */
  page?: string;
  /** Titles are domain names stored in ASCII form: international names are found and shown in their own letters. */
  domainNames?: boolean;
}

export type QuickSearchEntity = new () => ObjectLiteral;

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

  return qb.leftJoin(CustomerProfileEntity, 'customer', `customer.user_id = ${ownerColumn}`);
}

export const ofTenant = (entity: QuickSearchEntity, alias: string) => (context: QuickSearchSourceContext) =>
  from(context, entity, alias).where(`${alias}.tenant_id = :tenantId`, { tenantId: getRequiredTenantId() });

export const personName = (alias: string): string =>
  `NULLIF(TRIM(CONCAT_WS(' ', ${alias}.first_name, ${alias}.last_name)), '')`;
export const companyOrPerson = (alias: string): string =>
  `COALESCE(NULLIF(TRIM(${alias}.company), ''), ${personName(alias)})`;
/** Name of the customer in administration hits; needs the join of `ownedBy`. */
export const CUSTOMER_NAME = companyOrPerson('customer');
export const SHOWS_CUSTOMER: Pick<QuickSearchSource, 'related'> = {
  related: { scope: 'customer_profile:admin', fields: ['subtitle'] },
};

/** Records with `tenant_id` and `user_id` columns that customers and the administration have a page for. */
export interface CustomerRecordsDefinition {
  type: QuickSearchType;
  /** Resource of the list routes' scopes: customers need `<scope>:read`, the administration `<scope>:admin`. */
  scope: string;
  entity: QuickSearchEntity;
  alias: string;
  select: QuickSearchSelection;
  columns: readonly string[];
  orderBy: string;
  page?: string;
  domainNames?: boolean;
  /**
   * `with-shared`: customers also see records without an owner, which the operator provides to everyone. Default: every
   * record has an owner.
   */
  owner?: 'with-shared';
  /** Further conditions of the list routes. */
  refine?: (qb: SelectQueryBuilder<ObjectLiteral>, area: QuickSearchArea) => unknown;
}

/** The customer's and the administration's source of such records. */
export function customerRecords(definition: CustomerRecordsDefinition): QuickSearchSource[] {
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
      else if (area === 'admin') qb.leftJoin(CustomerProfileEntity, 'customer', `customer.user_id = ${owner}`);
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
