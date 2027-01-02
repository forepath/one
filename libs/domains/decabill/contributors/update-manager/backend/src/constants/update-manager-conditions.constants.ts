import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** States that somebody has to take care of. Read from the stored results, no server is asked. */
export const UPDATE_MANAGER_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'reboot_required',
    severity: 'warning',
    scope: 'system_updates:read',
    select: `SELECT m.item_id, NULL AS count, m.last_checked_at AS at
               FROM billing_update_manager_summaries m
              WHERE m.tenant_id = $1 AND m.reboot_required = true`,
  },
  {
    name: 'security_updates_pending',
    severity: 'warning',
    scope: 'system_updates:read',
    select: `SELECT m.item_id, m.security_count AS count, m.last_checked_at AS at
               FROM billing_update_manager_summaries m
              WHERE m.tenant_id = $1 AND m.security_count > 0`,
  },
];
