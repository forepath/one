import type { AddonServiceCondition } from '../service-conditions';

/** Conditions of the add-ons that are not contributors of their own yet. */
export const SERVICE_CONDITIONS: readonly AddonServiceCondition[] = [
  {
    name: 'interconnect_link_down',
    severity: 'warning',
    moduleKey: 'interconnect',
    scope: 'interconnect:read',
    select: `SELECT m.item_id, COUNT(DISTINCT l.id) AS count, MAX(l.last_collected_at) AS at
               FROM billing_interconnect_members m
               JOIN billing_interconnect_links l
                 ON l.tenant_id = m.tenant_id AND (m.id = l.member_a_id OR m.id = l.member_b_id)
              WHERE m.tenant_id = $1 AND m.kind = 'server' AND l.status = 'down'
              GROUP BY m.item_id`,
  },
  {
    name: 'app_installations_failing',
    severity: 'warning',
    moduleKey: 'application-store',
    scope: 'applications:read',
    select: `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MAX(i.updated_at) AS at
               FROM billing_app_store_installations i
              WHERE i.tenant_id = $1
                AND i.status IN ('failed', 'degraded', 'stopped')
              GROUP BY i.subscription_item_id`,
  },
  {
    name: 'backups_failed',
    severity: 'danger',
    moduleKey: 'backup-manager',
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
    moduleKey: 'backup-manager',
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
    moduleKey: 'backup-manager',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, NULL AS count, MIN(p.active_since) AS at
               FROM billing_backup_plans p
              WHERE p.tenant_id = $1 AND p.enabled = true
                AND NOT EXISTS (
                  SELECT 1 FROM billing_backup_targets t WHERE t.tenant_id = p.tenant_id AND t.user_id = p.user_id
                )
              GROUP BY p.subscription_item_id`,
  },
  {
    name: 'alerts_active',
    severity: 'danger',
    moduleKey: 'alert-manager',
    scope: 'alerts:read',
    staffOnly: true,
    select: `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MIN(i.started_at) AS at
               FROM billing_alert_incidents i
              WHERE i.tenant_id = $1 AND i.status = 'firing' AND i.severity = 'danger'
              GROUP BY i.subscription_item_id`,
  },
];
