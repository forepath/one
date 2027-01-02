import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { PROFILE_DISPLAY_NAME_SQL } from '../action-center/decabill-action-center.types';
import type {
  AdminBackorderRowDto,
  AdminBackordersPageDto,
  AdminBackordersSummaryDto,
  AdminBackorderStatus,
  ListAdminBackordersQueryDto,
} from '../dto/admin-backorders.dto';

const DEFAULT_PAGE_SIZE = 25;
/** Every open backorder of the tenant, both kinds, as one list (oldest first: they wait the longest). */
const OPEN_BACKORDERS_SQL = `
  SELECT 'plan' AS kind, b.id, NULL::varchar AS number, b.user_id, u.email AS customer_email,
         ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer_name, COALESCE(p.name, '') AS title, 1 AS item_count,
         b.status::text AS status, b.failure_reason AS reason, b.plan_id, b.created_at, b.updated_at
    FROM billing_backorders b
    JOIN users u ON u.id = b.user_id AND u.tenant_id = $1
    LEFT JOIN billing_customer_profiles cp ON cp.user_id = b.user_id
    LEFT JOIN billing_service_plans p ON p.id = b.plan_id
   WHERE b.status IN ('pending', 'retrying', 'fulfilling', 'failed')
  UNION ALL
  SELECT 'article' AS kind, o.id, o.order_number AS number, o.user_id, u.email AS customer_email,
         ${PROFILE_DISPLAY_NAME_SQL('cp')} AS customer_name,
         COALESCE((SELECT l.name FROM billing_article_order_lines l WHERE l.order_id = o.id ORDER BY l.position LIMIT 1), '')
           AS title,
         (SELECT COUNT(*) FROM billing_article_order_lines l WHERE l.order_id = o.id)::int AS item_count,
         'backordered' AS status, o.backorder_reason AS reason, NULL::uuid AS plan_id, o.created_at, o.updated_at
    FROM billing_article_orders o
    JOIN users u ON u.id = o.user_id
    LEFT JOIN billing_customer_profiles cp ON cp.user_id = o.user_id
   WHERE o.tenant_id = $1 AND o.status = 'backordered'
`;

/**
 * Administration view of backorders: plan backorders (waiting for capacity or stock) and backordered article orders
 * (waiting for stock) across all customers. The actions stay with their owners (`BackorderService`,
 * `ArticleOrdersService`).
 */
@Injectable()
export class AdminBackordersService {
  constructor(private readonly dataSource: DataSource) {}

  async list(query: ListAdminBackordersQueryDto): Promise<AdminBackordersPageDto> {
    const params: unknown[] = [getRequiredTenantId()];
    const where: string[] = [];

    if (query.kind) {
      params.push(query.kind);
      where.push(`kind = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      where.push(`status = $${params.length}`);
    }

    if (query.userId) {
      params.push(query.userId);
      where.push(`user_id = $${params.length}`);
    }

    const search = query.search?.trim();

    if (search) {
      params.push(`%${search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`);
      const term = `$${params.length}`;

      where.push(
        `(customer_email ILIKE ${term} OR customer_name ILIKE ${term} OR title ILIKE ${term} OR number ILIKE ${term})`,
      );
    }

    params.push(query.limit ?? DEFAULT_PAGE_SIZE, query.offset ?? 0);
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `
      SELECT *, COUNT(*) OVER () AS total
        FROM (${OPEN_BACKORDERS_SQL}) open_backorders
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY created_at ASC, id ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    if (rows.length === 0 && (query.offset ?? 0) > 0) {
      // Past the last page the window count has no row: count separately (the pager still needs the total).
      const counted: Array<{ total: string }> = await this.dataSource.query(
        `SELECT COUNT(*) AS total FROM (${OPEN_BACKORDERS_SQL}) open_backorders
          ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}`,
        params.slice(0, params.length - 2),
      );

      return { items: [], total: Number(counted[0]?.total ?? 0) };
    }

    return { items: rows.map(toRow), total: Number(rows[0]?.['total'] ?? 0) };
  }

  async summary(): Promise<AdminBackordersSummaryDto> {
    const rows: Array<{ kind: string; status: string; count: string }> = await this.dataSource.query(
      `SELECT kind, status, COUNT(*) AS count FROM (${OPEN_BACKORDERS_SQL}) open_backorders GROUP BY kind, status`,
      [getRequiredTenantId()],
    );
    const count = (kind: string, statuses: string[]) =>
      rows
        .filter((row) => row.kind === kind && statuses.includes(row.status))
        .reduce((sum, row) => sum + Number(row.count), 0);

    return {
      planWaiting: count('plan', ['pending', 'fulfilling']),
      planRetrying: count('plan', ['retrying']),
      planFailed: count('plan', ['failed']),
      articleBackordered: count('article', ['backordered']),
    };
  }
}

function toRow(row: Record<string, unknown>): AdminBackorderRowDto {
  const date = (value: unknown) => (value instanceof Date ? value : new Date(String(value))).toISOString();

  return {
    kind: row['kind'] === 'article' ? 'article' : 'plan',
    id: String(row['id']),
    number: (row['number'] as string | null) ?? null,
    userId: String(row['user_id']),
    customerEmail: (row['customer_email'] as string | null) ?? null,
    customerName: (row['customer_name'] as string | null)?.trim() || null,
    title: String(row['title'] ?? ''),
    itemCount: Number(row['item_count'] ?? 1),
    status: String(row['status']) as AdminBackorderStatus,
    reason: (row['reason'] as string | null) ?? null,
    planId: (row['plan_id'] as string | null) ?? null,
    createdAt: date(row['created_at']),
    updatedAt: date(row['updated_at']),
  };
}
