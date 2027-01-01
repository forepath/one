import type { UserInfoFromRequest } from '@forepath/decabill/backend/util-billing-access';

/** Part of the console a hit belongs to: the caller's own records or the administration. */
export const QUICK_SEARCH_AREAS = ['customer', 'admin'] as const;

export type QuickSearchArea = (typeof QUICK_SEARCH_AREAS)[number];

export const QUICK_SEARCH_TYPES = [
  'services',
  'subscriptions',
  'customer-profiles',
  'invoices',
  'offers',
  'documents',
  'projects',
  'tickets',
  'milestones',
  'article-orders',
  'backorders',
  'employee-profiles',
  'supplier-profiles',
  'service-plans',
  'service-types',
  'addons',
  'scripts',
  'meters',
  'promotions',
  'document-templates',
  'document-building-blocks',
  'datev-exports',
  'users',
  'shipments',
  'cloud-accounts',
  'dns-accounts',
  'supplier-invoices',
  'inventory-articles',
  'inventory-warehouses',
  'vehicles',
] as const;

/** Kinds of the core, and those of add-on modules (`<module key>.<kind>`, e.g. `interconnect.network`). */
export type QuickSearchType = (typeof QUICK_SEARCH_TYPES)[number] | `${string}.${string}`;

export type QuickSearchUser = UserInfoFromRequest & {
  /** Scope resources an administrator switched off for the way the request came in (MCP); their records are left out. */
  blockedAreas?: readonly string[];
};

/** The few fields a hit shows; plain text. */
export class QuickSearchHitDto {
  type!: QuickSearchType;
  area!: QuickSearchArea;
  id!: string;
  title!: string;
  /** Second line, e.g. the plan of a service or (administration only) the customer. */
  subtitle!: string | null;
  /** Business number of the record; its list is filtered by it. */
  number!: string | null;
  /** Record the page of the hit belongs to: subscription of a service, project of a ticket, profile of an account. */
  parentId!: string | null;
  /** Service (subscription item) a record of a module belongs to; its subscription is `parentId`. */
  itemId!: string | null;
  /** Swarm a record of a module belongs to; it has no service of its own then. */
  swarmId!: string | null;
  /** Part of the page: `detail` (the service has its own page), `open` / `history` (tab of the customer's list). */
  section!: 'detail' | 'open' | 'history' | null;
}

export class QuickSearchResponseDto {
  items!: QuickSearchHitDto[];
}
