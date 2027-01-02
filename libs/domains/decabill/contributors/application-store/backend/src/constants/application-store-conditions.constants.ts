import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** States that somebody has to take care of. Read from the stored results, no server is asked. */
export const APP_STORE_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'app_installations_failing',
    severity: 'warning',
    scope: 'applications:read',
    select: `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MAX(i.updated_at) AS at
               FROM billing_app_store_installations i
              WHERE i.tenant_id = $1 AND i.status IN ('failed', 'degraded', 'stopped')
              GROUP BY i.subscription_item_id`,
  },
];
