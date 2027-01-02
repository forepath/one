import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** States of plans that somebody has to take care of. Read from the stored results, no server is asked. */
export const BACKUP_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'backups_failed',
    severity: 'danger',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, COUNT(*) AS count, MAX(r.finished_at) AS at
               FROM billing_backup_plans p
               JOIN LATERAL (
                 SELECT b.status, b.finished_at FROM billing_backup_runs b
                  WHERE b.tenant_id = p.tenant_id AND b.plan_id = p.id AND b.status IN ('succeeded', 'warning', 'failed')
                  ORDER BY b.finished_at DESC NULLS LAST LIMIT 1
               ) r ON r.status = 'failed'
              WHERE p.tenant_id = $1 AND p.enabled = true
              GROUP BY p.subscription_item_id`,
  },
  {
    name: 'backups_overdue',
    severity: 'warning',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, COUNT(*) AS count, MIN(p.overdue_notified_at) AS at
               FROM billing_backup_plans p
              WHERE p.tenant_id = $1 AND p.enabled = true
                AND p.overdue_notified_at IS NOT NULL
              GROUP BY p.subscription_item_id`,
  },
  {
    name: 'backups_no_target',
    severity: 'warning',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, NULL AS count, MIN(p.active_since) AS at
               FROM billing_backup_plans p
              WHERE p.tenant_id = $1 AND p.enabled = true
                AND NOT EXISTS (
                  SELECT 1 FROM billing_backup_targets t WHERE t.tenant_id = p.tenant_id AND t.user_id = p.user_id
                )
              GROUP BY p.subscription_item_id`,
  },
];
