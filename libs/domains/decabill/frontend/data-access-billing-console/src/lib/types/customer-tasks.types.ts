export type CustomerTaskSeverity = 'info' | 'warning' | 'danger';

/** Something the signed-in customer can act on (`GET /customer-tasks`); worded by the console by `type`. */
export interface CustomerTask {
  type: string;
  itemId: string;
  severity: CustomerTaskSeverity;
  occurredAt: string | null;
  params: Record<string, string | number | null>;
  /** Checked off until then; null while open. */
  checkedUntil: string | null;
}
