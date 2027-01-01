/** Part of the console a record belongs to: the signed-in customer's own records or the administration. */
export type QuickSearchArea = 'customer' | 'admin';

/** Kinds of the core. */
export type QuickSearchCoreType =
  | 'services'
  | 'subscriptions'
  | 'customer-profiles'
  | 'invoices'
  | 'offers'
  | 'documents'
  | 'projects'
  | 'tickets'
  | 'milestones'
  | 'article-orders'
  | 'backorders'
  | 'employee-profiles'
  | 'supplier-profiles'
  | 'service-plans'
  | 'service-types'
  | 'addons'
  | 'scripts'
  | 'meters'
  | 'promotions'
  | 'document-templates'
  | 'document-building-blocks'
  | 'datev-exports'
  | 'users'
  | 'shipments'
  | 'cloud-accounts'
  | 'dns-accounts'
  | 'supplier-invoices'
  | 'inventory-articles'
  | 'inventory-warehouses'
  | 'vehicles';

/** Kinds of the core, and those of add-on modules (`<module key>.<kind>`, e.g. `interconnect.network`). */
export type QuickSearchRecordType = QuickSearchCoreType | `${string}.${string}`;

/** A record the signed-in user may open (`GET /quick-search`); titles are plain text. */
export interface QuickSearchRecord {
  type: QuickSearchRecordType;
  area: QuickSearchArea;
  id: string;
  title: string;
  subtitle: string | null;
  number: string | null;
  /** Subscription of a service, project of a ticket or milestone, customer profile of an account. */
  parentId: string | null;
  /** Service a record of a module belongs to; its subscription is `parentId`. */
  itemId: string | null;
  /** Swarm a record belongs to; it has no service then. */
  swarmId?: string | null;
  section: 'detail' | 'open' | 'history' | null;
}

export interface QuickSearchResponse {
  items: QuickSearchRecord[];
}
