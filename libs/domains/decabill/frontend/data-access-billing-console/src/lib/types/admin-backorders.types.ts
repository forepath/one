/** Admin backorders: plan backorders and backordered article orders of all customers in one list. */

export type AdminBackorderKind = 'plan' | 'article';

/** Plan backorders: pending, retrying, fulfilling or failed; article orders: backordered. */
export type AdminBackorderStatus = 'pending' | 'retrying' | 'fulfilling' | 'failed' | 'backordered';

export interface AdminBackorderRow {
  kind: AdminBackorderKind;
  /** Backorder id (plan) or article order id (article). */
  id: string;
  /** Article order number (ORD-…); null for plan backorders. */
  number: string | null;
  userId: string;
  customerEmail: string | null;
  customerName: string | null;
  /** Plan name, or the first article of the order. */
  title: string;
  /** Articles in the order (1 for a plan backorder). */
  itemCount: number;
  status: AdminBackorderStatus;
  /** Last failure or shortage text. */
  reason: string | null;
  planId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminBackordersPage {
  items: AdminBackorderRow[];
  total: number;
}

export interface AdminBackordersSummary {
  planWaiting: number;
  planRetrying: number;
  planFailed: number;
  articleBackordered: number;
}

export interface AdminBackordersListParams {
  kind?: AdminBackorderKind;
  status?: AdminBackorderStatus;
  /** Customer e-mail / name, plan name, order number or article name (max 200 characters). */
  search?: string;
  /** Only this customer's backorders (user id, UUID v4). */
  userId?: string;
  /** At most 100. */
  limit?: number;
  offset?: number;
}

/** Outcome of one row of a bulk retry (shape of the shared bulk result, so the page summarizes it the same way). */
export interface AdminBackorderBulkItemResult {
  item: AdminBackorderRow;
  outcome: 'succeeded' | 'denied' | 'failed';
  error?: string;
}

export interface AdminBackordersBulkResult {
  results: AdminBackorderBulkItemResult[];
  succeeded: AdminBackorderRow[];
  denied: AdminBackorderRow[];
  failed: AdminBackorderRow[];
}

/** Plan backorders can be retried while they wait (not while being fulfilled, not after failing). */
export function isAdminBackorderRetryable(row: Pick<AdminBackorderRow, 'kind' | 'status'>): boolean {
  return row.kind === 'article' ? row.status === 'backordered' : row.status === 'pending' || row.status === 'retrying';
}

/** Plan backorders can be cancelled unless they are being fulfilled right now. */
export function isAdminPlanBackorderCancellable(row: Pick<AdminBackorderRow, 'kind' | 'status'>): boolean {
  return row.kind === 'plan' && (row.status === 'pending' || row.status === 'retrying' || row.status === 'failed');
}
