import { createHash } from 'node:crypto';

import type { CustomerTask } from '@forepath/decabill/backend/util-contributor-host';

const SCOPE_PREFIX = 'customer:';
const SCOPE_KEY_MAX_LENGTH = 64;

/**
 * Checks share the table of the staff action center under a scope of their own, so neither side ever reads the
 * other's entries (the action center only looks at the plain tenant id).
 */
export function customerTaskScopeKey(tenantId: string): string {
  const key = `${SCOPE_PREFIX}${tenantId}`;

  return key.length <= SCOPE_KEY_MAX_LENGTH
    ? key
    : `${SCOPE_PREFIX}${createHash('sha256').update(tenantId).digest('hex').slice(0, 48)}`;
}

export function customerTaskKey(task: Pick<CustomerTask, 'type' | 'itemId'>): string {
  return `${task.type}|${task.itemId}`;
}

const SEVERITY_ORDER = { danger: 0, warning: 1, info: 2 } as const;

/** Most urgent first, then the oldest: it waits the longest. */
export function compareCustomerTasks(a: CustomerTask, b: CustomerTask): number {
  return (
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    (a.occurredAt ?? '9').localeCompare(b.occurredAt ?? '9') ||
    customerTaskKey(a).localeCompare(customerTaskKey(b))
  );
}
