/** Part of the console a record belongs to: the own records of the signed-in customer, or the administration. */
export type QuickSearchRecordArea = 'customer' | 'admin';

/** A record that the signed-in user may open. Texts are plain text. */
export interface QuickSearchRecord {
  /** Kind of record, for example `invoices`. Kinds of add-ons start with their key: `interconnect.network`. */
  type: string;
  area: QuickSearchRecordArea;
  id: string;
  title: string;
  /** Second line, for example the plan of a service, or in the administration the customer. */
  subtitle: string | null;
  /** Business number of the record. Its list is filtered by it. */
  number: string | null;
  /** Record the page of the hit belongs to: subscription of a service, project of a ticket, profile of an account. */
  parentId: string | null;
  /** Service that a record of an add-on belongs to. Its subscription is `parentId`. */
  itemId: string | null;
  /** Swarm that a record of an add-on belongs to. It has no service of its own then. */
  swarmId?: string | null;
  /** Part of the page: `detail` (the service has its own page), `open` or `history` (tab of the customer's list). */
  section: 'detail' | 'open' | 'history' | null;
}

export interface QuickSearchResponse {
  items: QuickSearchRecord[];
}

/** What the search index keeps about a record. */
export interface TenantSearchDocument {
  id: string;
  tenantId: string;
  entityType: string;
  [field: string]: string | number | boolean;
}
