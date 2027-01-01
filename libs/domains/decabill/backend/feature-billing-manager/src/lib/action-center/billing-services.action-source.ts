import {
  limitActionCenterSql,
  taskGroup,
  toCount,
  toIsoString,
  type ActionCenterCollectContext,
  type ActionCenterGroupDraft,
  type ActionCenterSource,
  type ActionCenterSqlRunner,
  type ActionCenterTaskDefinition,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DECABILL_ACTION_TYPES as T, PROFILE_DISPLAY_NAME_SQL } from './decabill-action-center.types';

interface ServiceRow {
  id: string;
  subscription_id: string;
  number: string | null;
  label: string | null;
  customer: string | null;
  count: string | number | null;
  at: Date | null;
  total: string;
}

/**
 * Services of live subscriptions whose add-on `moduleKey` is active (`it` = item, `s` = subscription, `cp` = customer
 * profile; `$1` = tenant). Removed add-ons keep their summaries until cleanup: they never count.
 */
const SERVICE_JOINS = (moduleKey: string) => `
  JOIN billing_subscription_items it ON it.id = x.item_id
  JOIN billing_subscriptions s ON s.id = it.subscription_id AND s.status <> 'canceled'
  JOIN users u ON u.id = s.user_id AND u.tenant_id = $1
  LEFT JOIN billing_customer_profiles cp ON cp.user_id = s.user_id
 WHERE EXISTS (
   SELECT 1 FROM billing_subscription_addons sa
     JOIN billing_addons ad ON ad.id = sa.addon_id
    WHERE sa.subscription_id = s.id AND sa.status = 'active' AND ad.module_key = '${moduleKey}'
 )`;
/** Signatures older than this count as outdated (same as the Antivirus notices and the console's Antivirus tab). */
const SIGNATURES_OUTDATED_INTERVAL = `interval '3 days'`;

/**
 * Services that need attention while a condition lasts (derived from the stored host state, so entries disappear on
 * their own once the condition is over): open Antivirus findings, a stopped resident scanner, outdated signatures, a
 * required reboot and pending security updates (Update Manager), Interconnect links that are down, failing
 * Application Store installations and backups that failed, are overdue or have no target.
 */
@Injectable()
export class BillingServicesActionSource implements ActionCenterSource {
  readonly key = 'decabill.services';
  readonly types = [
    T.servicesAntivirusThreats,
    T.servicesAntivirusScannerDown,
    T.servicesAntivirusSignaturesOutdated,
    T.servicesRebootRequired,
    T.servicesSecurityUpdatesPending,
    T.servicesInterconnectLinkDown,
    T.servicesAppInstallationsFailing,
    T.servicesBackupsFailed,
    T.servicesBackupsOverdue,
    T.servicesBackupsNoTarget,
    T.servicesAlertsActive,
  ];

  /** At most a few concurrent queries per source (see `limitActionCenterSql`). */
  private readonly sql: ActionCenterSqlRunner;

  constructor(dataSource: DataSource) {
    this.sql = limitActionCenterSql(dataSource);
  }

  async collect(context: ActionCenterCollectContext): Promise<ActionCenterGroupDraft[]> {
    const groups = await Promise.all([
      // Open findings: still `detected` in finished scans not superseded by a later completed full-system scan (see
      // `countOpenAntivirusFindings`).
      this.services(
        { type: T.servicesAntivirusThreats, category: 'subscriptions', severity: 'danger' },
        context,
        `SELECT sc.subscription_item_id AS item_id, SUM(sc.open_count) AS count, MAX(sc.started_at) AS at
           FROM (
             SELECT f.subscription_item_id, f.started_at,
                    (SELECT COUNT(*) FROM jsonb_array_elements(f.findings) e WHERE e ->> 'state' = 'detected') AS open_count
               FROM billing_antivirus_scans f
              WHERE f.tenant_id = $1 AND f.status <> 'running'
                AND f.findings @> '[{"state":"detected"}]'::jsonb
                AND NOT EXISTS (
                  SELECT 1 FROM billing_antivirus_scans later
                   WHERE later.tenant_id = f.tenant_id AND later.subscription_item_id = f.subscription_item_id
                     AND later.status = 'completed' AND later.paths = '[]'::jsonb AND later.started_at > f.started_at
                )
           ) sc
          GROUP BY sc.subscription_item_id`,
        'antivirus',
      ),
      this.services(
        { type: T.servicesAntivirusScannerDown, category: 'subscriptions', severity: 'danger' },
        context,
        `SELECT a.item_id, NULL AS count, a.last_collected_at AS at
           FROM billing_antivirus_summaries a
          WHERE a.tenant_id = $1 AND a.installed = true AND a.daemon_expected = true AND a.daemon_active = false`,
        'antivirus',
      ),
      this.services(
        { type: T.servicesAntivirusSignaturesOutdated, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT a.item_id, NULL AS count, a.signatures_updated_at AS at
           FROM billing_antivirus_summaries a
          WHERE a.tenant_id = $1 AND a.installed = true AND a.signatures_updated_at IS NOT NULL
            AND a.last_collected_at - a.signatures_updated_at > ${SIGNATURES_OUTDATED_INTERVAL}`,
        'antivirus',
      ),
      this.services(
        { type: T.servicesRebootRequired, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT m.item_id, NULL AS count, m.last_checked_at AS at
           FROM billing_update_manager_summaries m
          WHERE m.tenant_id = $1 AND m.reboot_required = true`,
        'update-manager',
      ),
      this.services(
        { type: T.servicesSecurityUpdatesPending, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT m.item_id, m.security_count AS count, m.last_checked_at AS at
           FROM billing_update_manager_summaries m
          WHERE m.tenant_id = $1 AND m.security_count > 0`,
        'update-manager',
      ),
      // Down links of a server member (either end; external devices have no service). Links of removed members are
      // deleted with them, so the count follows the current topology.
      this.services(
        { type: T.servicesInterconnectLinkDown, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT m.item_id, COUNT(DISTINCT l.id) AS count, MAX(l.last_collected_at) AS at
           FROM billing_interconnect_links l
           JOIN billing_interconnect_members m
             ON m.tenant_id = l.tenant_id AND (m.id = l.member_a_id OR m.id = l.member_b_id)
          WHERE l.tenant_id = $1 AND l.status = 'down' AND m.kind = 'server' AND m.item_id IS NOT NULL
          GROUP BY m.item_id`,
        'interconnect',
      ),
      // Applications of the Application Store that failed or no longer run (the shared ingress included).
      this.services(
        { type: T.servicesAppInstallationsFailing, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MAX(i.updated_at) AS at
           FROM billing_app_store_installations i
          WHERE i.tenant_id = $1 AND i.subscription_item_id IS NOT NULL AND i.status IN ('failed', 'degraded', 'stopped')
          GROUP BY i.subscription_item_id`,
        'application-store',
      ),
      // Plans whose newest finished attempt failed.
      this.services(
        { type: T.servicesBackupsFailed, category: 'subscriptions', severity: 'danger' },
        context,
        `SELECT p.subscription_item_id AS item_id, COUNT(*) AS count, MAX(r.finished_at) AS at
           FROM billing_backup_plans p
           JOIN LATERAL (
             SELECT b.status, b.finished_at FROM billing_backup_runs b
              WHERE b.tenant_id = p.tenant_id AND b.plan_id = p.id AND b.status IN ('succeeded', 'warning', 'failed')
              ORDER BY b.finished_at DESC NULLS LAST LIMIT 1
           ) r ON r.status = 'failed'
          WHERE p.tenant_id = $1 AND p.enabled = true
          GROUP BY p.subscription_item_id`,
        'backup-manager',
      ),
      // Set by the backup worker, cleared by the next usable backup.
      this.services(
        { type: T.servicesBackupsOverdue, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT p.subscription_item_id AS item_id, COUNT(*) AS count, MIN(p.overdue_notified_at) AS at
           FROM billing_backup_plans p
          WHERE p.tenant_id = $1 AND p.enabled = true AND p.overdue_notified_at IS NOT NULL
          GROUP BY p.subscription_item_id`,
        'backup-manager',
      ),
      this.services(
        { type: T.servicesBackupsNoTarget, category: 'subscriptions', severity: 'warning' },
        context,
        `SELECT p.subscription_item_id AS item_id, NULL AS count, MIN(p.active_since) AS at
           FROM billing_backup_plans p
          WHERE p.tenant_id = $1 AND p.enabled = true
            AND NOT EXISTS (
              SELECT 1 FROM billing_backup_targets t WHERE t.tenant_id = p.tenant_id AND t.user_id = p.user_id
            )
          GROUP BY p.subscription_item_id`,
        'backup-manager',
      ),
      this.services(
        { type: T.servicesAlertsActive, category: 'subscriptions', severity: 'danger' },
        context,
        `SELECT i.subscription_item_id AS item_id, COUNT(*) AS count, MIN(i.started_at) AS at
           FROM billing_alert_incidents i
          WHERE i.tenant_id = $1 AND i.status = 'firing' AND i.severity = 'danger'
          GROUP BY i.subscription_item_id`,
        'alert-manager',
      ),
    ]);

    return groups.flat();
  }

  /** One group of services; `select` yields `item_id`, `count` (or NULL) and `at` per service. */
  private async services(
    definition: ActionCenterTaskDefinition,
    context: ActionCenterCollectContext,
    select: string,
    moduleKey: string,
  ): Promise<ActionCenterGroupDraft[]> {
    const rows: ServiceRow[] = await this.sql.query(
      `SELECT it.id, s.id AS subscription_id, s.number, COALESCE(NULLIF(it.display_name, ''), it.hostname) AS label,
              ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer, x.count, x.at, COUNT(*) OVER () AS total
         FROM (${select}) x
         ${SERVICE_JOINS(moduleKey)}
        ORDER BY x.at DESC NULLS LAST
        LIMIT $2`,
      [context.scopeKey, context.itemLimit],
    );

    return taskGroup(
      definition,
      toCount(rows[0]?.total),
      rows.map((row) => ({
        id: row.id,
        occurredAt: toIsoString(row.at),
        params: {
          subscriptionId: row.subscription_id,
          itemId: row.id,
          number: row.number,
          label: row.label,
          customer: row.customer,
          ...(row.count !== null && row.count !== undefined ? { count: Number(row.count) } : {}),
        },
      })),
    );
  }
}
