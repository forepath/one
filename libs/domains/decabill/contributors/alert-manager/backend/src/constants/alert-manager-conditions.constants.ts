import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** Customers see each running alert as a task of its own, so this one is for the staff. */
export const ALERT_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'alerts_active',
    severity: 'danger',
    scope: 'alerts:read',
    staffOnly: true,
    select: `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MIN(i.started_at) AS at
               FROM billing_alert_incidents i
              WHERE i.tenant_id = $1 AND i.status = 'firing' AND i.severity = 'danger'
              GROUP BY i.subscription_item_id`,
  },
];
