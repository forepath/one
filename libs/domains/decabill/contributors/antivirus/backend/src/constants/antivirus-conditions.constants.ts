import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** States that somebody has to take care of. Read from the stored results, no server is asked. */
export const ANTIVIRUS_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'antivirus_threats',
    severity: 'danger',
    scope: 'antivirus:read',
    // Still `detected` in finished scans that no later completed full-system scan supersedes.
    select: `SELECT f.subscription_item_id AS item_id, MAX(f.started_at) AS at,
                    SUM((SELECT COUNT(*) FROM jsonb_array_elements(f.findings) e WHERE e ->> 'state' = 'detected'))
                      AS count
               FROM billing_antivirus_scans f
              WHERE f.tenant_id = $1 AND f.status <> 'running'
                AND f.findings @> '[{"state":"detected"}]'::jsonb
                AND NOT EXISTS (
                  SELECT 1 FROM billing_antivirus_scans later
                   WHERE later.tenant_id = f.tenant_id AND later.subscription_item_id = f.subscription_item_id
                     AND later.status = 'completed' AND later.paths = '[]'::jsonb AND later.started_at > f.started_at
                )
              GROUP BY f.subscription_item_id`,
  },
  {
    name: 'antivirus_scanner_down',
    severity: 'danger',
    scope: 'antivirus:read',
    select: `SELECT a.item_id, NULL AS count, a.last_collected_at AS at
               FROM billing_antivirus_summaries a
              WHERE a.tenant_id = $1 AND a.installed = true
                AND a.daemon_expected = true AND a.daemon_active = false`,
  },
  {
    name: 'antivirus_signatures_outdated',
    severity: 'warning',
    scope: 'antivirus:read',
    select: `SELECT a.item_id, NULL AS count, a.signatures_updated_at AS at
               FROM billing_antivirus_summaries a
              WHERE a.tenant_id = $1 AND a.installed = true
                AND a.signatures_updated_at IS NOT NULL
                AND a.last_collected_at - a.signatures_updated_at > interval '3 days'`,
  },
];
