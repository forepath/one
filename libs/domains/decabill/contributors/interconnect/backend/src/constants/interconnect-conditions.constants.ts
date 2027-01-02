import type { ServiceCondition } from '@forepath/decabill/backend/util-contributor-host';

/** States that somebody has to take care of. Read from the stored results, no server is asked. */
export const INTERCONNECT_CONDITIONS: readonly ServiceCondition[] = [
  {
    name: 'interconnect_link_down',
    severity: 'warning',
    scope: 'interconnect:read',
    select: `SELECT m.item_id, COUNT(DISTINCT l.id) AS count, MAX(l.last_collected_at) AS at
               FROM billing_interconnect_members m
               JOIN billing_interconnect_links l
                 ON l.tenant_id = m.tenant_id AND (m.id = l.member_a_id OR m.id = l.member_b_id)
              WHERE m.tenant_id = $1 AND m.kind = 'server' AND l.status = 'down'
              GROUP BY m.item_id`,
  },
];
