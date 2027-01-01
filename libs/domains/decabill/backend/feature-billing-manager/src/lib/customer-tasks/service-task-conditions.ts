import { CUSTOMER_TASK_TYPES as T } from './customer-tasks.constants';
import type { CustomerTaskSeverity } from './customer-tasks.types';

export interface ServiceTaskCondition {
  type: string;
  severity: CustomerTaskSeverity;
  moduleKey: string;
  /** Read scope of the add-on: access tokens without it do not see the task. */
  scope: string;
  /** Yields `item_id`, `count` (or NULL) and `at` per service; `$1` = tenant, `$2` = the customer's own services. */
  select: string;
}

/**
 * Conditions of services the customer can fix themselves, read from the stored host state (no server is contacted).
 * Same conditions as `BillingServicesActionSource` of the staff action center, limited to the given services.
 */
export const SERVICE_TASK_CONDITIONS: readonly ServiceTaskCondition[] = [
  {
    type: T.antivirusThreats,
    severity: 'danger',
    moduleKey: 'antivirus',
    scope: 'antivirus:read',
    // Still `detected` in finished scans that no later completed full-system scan supersedes.
    select: `SELECT f.subscription_item_id AS item_id, MAX(f.started_at) AS at,
                    SUM((SELECT COUNT(*) FROM jsonb_array_elements(f.findings) e WHERE e ->> 'state' = 'detected'))
                      AS count
               FROM billing_antivirus_scans f
              WHERE f.tenant_id = $1 AND f.subscription_item_id = ANY($2::uuid[]) AND f.status <> 'running'
                AND f.findings @> '[{"state":"detected"}]'::jsonb
                AND NOT EXISTS (
                  SELECT 1 FROM billing_antivirus_scans later
                   WHERE later.tenant_id = f.tenant_id AND later.subscription_item_id = f.subscription_item_id
                     AND later.status = 'completed' AND later.paths = '[]'::jsonb AND later.started_at > f.started_at
                )
              GROUP BY f.subscription_item_id`,
  },
  {
    type: T.antivirusScannerDown,
    severity: 'danger',
    moduleKey: 'antivirus',
    scope: 'antivirus:read',
    select: `SELECT a.item_id, NULL AS count, a.last_collected_at AS at
               FROM billing_antivirus_summaries a
              WHERE a.tenant_id = $1 AND a.item_id = ANY($2::uuid[]) AND a.installed = true
                AND a.daemon_expected = true AND a.daemon_active = false`,
  },
  {
    type: T.antivirusSignaturesOutdated,
    severity: 'warning',
    moduleKey: 'antivirus',
    scope: 'antivirus:read',
    select: `SELECT a.item_id, NULL AS count, a.signatures_updated_at AS at
               FROM billing_antivirus_summaries a
              WHERE a.tenant_id = $1 AND a.item_id = ANY($2::uuid[]) AND a.installed = true
                AND a.signatures_updated_at IS NOT NULL
                AND a.last_collected_at - a.signatures_updated_at > interval '3 days'`,
  },
  {
    type: T.rebootRequired,
    severity: 'warning',
    moduleKey: 'update-manager',
    scope: 'system_updates:read',
    select: `SELECT m.item_id, NULL AS count, m.last_checked_at AS at
               FROM billing_update_manager_summaries m
              WHERE m.tenant_id = $1 AND m.item_id = ANY($2::uuid[]) AND m.reboot_required = true`,
  },
  {
    type: T.securityUpdatesPending,
    severity: 'warning',
    moduleKey: 'update-manager',
    scope: 'system_updates:read',
    select: `SELECT m.item_id, m.security_count AS count, m.last_checked_at AS at
               FROM billing_update_manager_summaries m
              WHERE m.tenant_id = $1 AND m.item_id = ANY($2::uuid[]) AND m.security_count > 0`,
  },
  {
    type: T.interconnectLinkDown,
    severity: 'warning',
    moduleKey: 'interconnect',
    scope: 'interconnect:read',
    select: `SELECT m.item_id, COUNT(DISTINCT l.id) AS count, MAX(l.last_collected_at) AS at
               FROM billing_interconnect_members m
               JOIN billing_interconnect_links l
                 ON l.tenant_id = m.tenant_id AND (m.id = l.member_a_id OR m.id = l.member_b_id)
              WHERE m.tenant_id = $1 AND m.item_id = ANY($2::uuid[]) AND m.kind = 'server' AND l.status = 'down'
              GROUP BY m.item_id`,
  },
  {
    type: T.appInstallationsFailing,
    severity: 'warning',
    moduleKey: 'application-store',
    scope: 'applications:read',
    select: `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MAX(i.updated_at) AS at
               FROM billing_app_store_installations i
              WHERE i.tenant_id = $1 AND i.subscription_item_id = ANY($2::uuid[])
                AND i.status IN ('failed', 'degraded', 'stopped')
              GROUP BY i.subscription_item_id`,
  },
  {
    type: T.backupsFailed,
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
              WHERE p.tenant_id = $1 AND p.subscription_item_id = ANY($2::uuid[]) AND p.enabled = true
              GROUP BY p.subscription_item_id`,
  },
  {
    type: T.backupsOverdue,
    severity: 'warning',
    moduleKey: 'backup-manager',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, COUNT(*) AS count, MIN(p.overdue_notified_at) AS at
               FROM billing_backup_plans p
              WHERE p.tenant_id = $1 AND p.subscription_item_id = ANY($2::uuid[]) AND p.enabled = true
                AND p.overdue_notified_at IS NOT NULL
              GROUP BY p.subscription_item_id`,
  },
  {
    type: T.backupsNoTarget,
    severity: 'warning',
    moduleKey: 'backup-manager',
    scope: 'backups:read',
    select: `SELECT p.subscription_item_id AS item_id, NULL AS count, MIN(p.active_since) AS at
               FROM billing_backup_plans p
              WHERE p.tenant_id = $1 AND p.subscription_item_id = ANY($2::uuid[]) AND p.enabled = true
                AND NOT EXISTS (
                  SELECT 1 FROM billing_backup_targets t WHERE t.tenant_id = p.tenant_id AND t.user_id = p.user_id
                )
              GROUP BY p.subscription_item_id`,
  },
];
