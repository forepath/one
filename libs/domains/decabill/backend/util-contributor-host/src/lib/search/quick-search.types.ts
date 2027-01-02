import type { DataSource, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import type { QUICK_SEARCH_AREAS } from './constants/quick-search.source.constants';

export type QuickSearchArea = (typeof QUICK_SEARCH_AREAS)[number];

export interface QuickSearchAccessRule {
  area: QuickSearchArea;
  /** PAT scopes of the list route of the same records; a token needs all of them. */
  scopes: readonly string[];
  /** Records whose list route is closed to managers. */
  adminOnly?: boolean;
}

/** Kinds of records of a contributor: `<key>.<kind>`, for example `interconnect.network`. */
export type ContributedSearchType = `${string}.${string}`;

export interface QuickSearchSourceContext {
  dataSource: DataSource;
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
export interface QuickSearchSource<
  TType extends string = ContributedSearchType,
  TContext extends QuickSearchSourceContext = QuickSearchSourceContext,
> extends QuickSearchAccessRule {
  type: TType;
  scoped: (context: TContext) => SelectQueryBuilder<ObjectLiteral>;
  select: QuickSearchSelection;
  /** SQL expressions the words are looked up in. */
  columns: readonly string[];
  /** Host names and IP addresses: looked up for words with a dot or colon only, or "com" would find every service. */
  addresses?: readonly string[];
  /** Fields of a hit that come from another kind of record; access tokens need that scope too to see them. */
  related?: { scope: string; fields: ('subtitle' | 'number' | 'parentId')[] };
  /** Newest first within equally good hits. */
  orderBy: string;
  /** Navigation entry of a module page: records are found only while the caller has that page. */
  page?: string;
  /** Titles are domain names stored in ASCII form: international names are found and shown in their own letters. */
  domainNames?: boolean;
}

/** Source of the application or one of its areas. */
export interface HostQuickSearchSource extends QuickSearchSource<string> {
  /** Search index of the administration's lists; it only proposes ids. */
  index?: { entityType: string; idColumn: string; fields: readonly string[] };
  /** For records of a feature that can be switched off. */
  isEnabled?: () => boolean;
}

export interface AddonQuickSearch {
  /** Key of the add-on. The types of its sources start with it. */
  key: string;
  sources: readonly QuickSearchSource[];
}

/** What the quick search looks through. */
export interface QuickSearchRecordsApi {
  listSources(): readonly HostQuickSearchSource[];
  listAddonSources(): readonly AddonQuickSearch[];
  /** Pages of add-ons that the user has in the sidebar, per part of the console. */
  listAddonPages(user: {
    userId: string;
    isAdmin: boolean;
  }): Promise<Record<QuickSearchArea, readonly { id: string }[]>>;
}

/** An entity of the contributor, or one of the `HOST_TABLES`. */
export type QuickSearchEntity = (new () => ObjectLiteral) | string;

/** Records with `tenant_id` and `user_id` columns that customers and the administration have a page for. */
export interface CustomerRecordsDefinition<TType extends string = ContributedSearchType> {
  type: TType;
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
