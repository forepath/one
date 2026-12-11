import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { fromCents, toCents } from '../../accounting/utils/accounting-money.util';
import {
  COST_CENTER_UNASSIGNED,
  CostCenterAssignmentTarget,
  CostCenterDirection,
  CostCenterKind,
  CostCenterOrigin,
  CostCenterSourceType,
} from '../constants/cost-center.constants';
import type {
  CostCenterAssignmentDto,
  CostCenterAssignmentTargetsQueryDto,
  CostCenterBookingsQueryDto,
  CostCenterBudgetDto,
  CostCenterFieldsDto,
  CostCenterListQueryDto,
  CostCenterReallocationDto,
} from '../dto/cost-center.dto';
import type { CostCenterViewScope } from '../utils/cost-center-scope.util';

import { CostCenterLedgerService } from './cost-center-ledger.service';

export interface CostCenterListItem {
  id: string;
  tenantId: string;
  number: string;
  name: string;
  description: string | null;
  kind: string;
  parentId: string | null;
  responsible: string | null;
  isDefault: boolean;
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
  income: number;
  expense: number;
  result: number;
  /** Including all sub cost centers. */
  totalIncome: number;
  totalExpense: number;
  totalResult: number;
  budgetIncome: number | null;
  budgetExpense: number | null;
  assignmentCount: number;
  bookingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Assignment target tables: label columns and how the tenant is resolved. */
const TARGETS: Record<
  CostCenterAssignmentTarget,
  { from: string; tenant: string; label: string; secondary: string; active: string; search: string[] }
> = {
  [CostCenterAssignmentTarget.SERVICE_PLAN]: {
    from: 'billing_service_plans t',
    tenant: 't.tenant_id',
    label: 't.name',
    secondary: 'NULL',
    active: 't.is_active',
    search: ['t.name'],
  },
  [CostCenterAssignmentTarget.ADDON]: {
    from: 'billing_addons t',
    tenant: 't.tenant_id',
    label: 't.name',
    secondary: 'NULL',
    active: 't.is_active',
    search: ['t.name'],
  },
  [CostCenterAssignmentTarget.PROJECT]: {
    from: 'billing_projects t JOIN users u ON u.id = t.user_id',
    tenant: 'u.tenant_id',
    label: 't.name',
    secondary: 'u.email',
    active: 'TRUE',
    search: ['t.name', 'u.email'],
  },
  [CostCenterAssignmentTarget.INVENTORY_ARTICLE]: {
    from: 'billing_inventory_articles t',
    tenant: 't.tenant_id',
    label: 't.name',
    secondary: 't.article_number',
    active: 't.is_active',
    search: ['t.name', 't.article_number'],
  },
  [CostCenterAssignmentTarget.SUPPLIER]: {
    from: 'billing_supplier_profiles t',
    tenant: 't.tenant_id',
    label: "COALESCE(NULLIF(TRIM(t.company), ''), TRIM(CONCAT(t.first_name, ' ', t.last_name)), t.supplier_number)",
    secondary: 't.supplier_number',
    active: 'TRUE',
    search: ['t.company', 't.first_name', 't.last_name', 't.supplier_number'],
  },
  [CostCenterAssignmentTarget.VEHICLE]: {
    from: 'billing_vehicles t',
    tenant: 't.tenant_id',
    label: 't.license_plate',
    secondary: "CONCAT_WS(' ', t.vehicle_number, t.make, t.model)",
    active: "t.status <> 'disposed'",
    search: ['t.license_plate', 't.vehicle_number', 't.make', 't.model', 't.vin'],
  },
};
const MAX_EXPORT_ROWS = 50_000;

/** Escapes LIKE wildcards of a search term. */
function likeTerm(search: string): string {
  return `%${search.trim().replace(/[%_\\]/g, '\\$&')}%`;
}

function round(value: number | string | null | undefined): number {
  return fromCents(toCents(value ?? 0));
}

/**
 * Cost center administration: master data (hierarchy, tenant default, validity), default assignments, yearly
 * budgets, the cost center journal (filters, CSV export), manual reallocations and statistics. Reads take a scope
 * (one tenant or all); writes always name exactly one tenant and check that every referenced row belongs to it.
 */
@Injectable()
export class CostCentersAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: CostCenterLedgerService,
  ) {}

  // ── Master data ──────────────────────────────────────────────────────────

  /**
   * Cost centers of one tenant per state (one query; OTEL gauges): `inactive` (switched off), `expired` (validity
   * ended), `scheduled` (validity not started yet) or `active`.
   */
  async countByState(tenantId: string): Promise<Record<string, number>> {
    const rows: Array<{ state: string; count: number }> = await this.dataSource.query(
      `SELECT CASE
                WHEN NOT c.active THEN 'inactive'
                WHEN c.valid_to IS NOT NULL AND c.valid_to < CURRENT_DATE THEN 'expired'
                WHEN c.valid_from IS NOT NULL AND c.valid_from > CURRENT_DATE THEN 'scheduled'
                ELSE 'active'
              END AS state,
              COUNT(*)::int AS count
       FROM billing_cost_centers c
       WHERE c.tenant_id = $1
       GROUP BY 1`,
      [tenantId],
    );

    return Object.fromEntries(rows.map((row) => [row.state, Number(row.count)]));
  }

  async list(scope: CostCenterViewScope, q: CostCenterListQueryDto): Promise<CostCenterListItem[]> {
    const to = q.to ?? new Date().toISOString().slice(0, 10);
    const from = q.from ?? `${to.slice(0, 4)}-01-01`;
    const year = Number(to.slice(0, 4));
    const params: unknown[] = [from, to, year];
    let where = 'TRUE';

    if (scope.tenantFilter !== null) {
      params.push(scope.tenantFilter);
      where = `c.tenant_id = $${params.length}`;
    }

    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT c.id, c.tenant_id, c.number, c.name, c.description, c.kind, c.parent_id, c.responsible, c.is_default,
              c.active, c.valid_from::text AS valid_from, c.valid_to::text AS valid_to, c.created_at, c.updated_at,
              COALESCE(b.income, 0)::float AS income, COALESCE(b.expense, 0)::float AS expense,
              COALESCE(b.bookings, 0)::int AS bookings,
              ${fxBudget('bu.income_budget')}::float AS budget_income,
              ${fxBudget('bu.expense_budget')}::float AS budget_expense,
              (SELECT COUNT(*) FROM billing_cost_center_assignments a WHERE a.cost_center_id = c.id)::int AS assignments
       FROM billing_cost_centers c
       LEFT JOIN (
         SELECT cost_center_id,
                SUM(CASE WHEN direction = 'income' THEN ${fxAmount()} ELSE 0 END) AS income,
                SUM(CASE WHEN direction = 'expense' THEN ${fxAmount()} ELSE 0 END) AS expense,
                COUNT(*) AS bookings
         FROM billing_cost_center_bookings
         WHERE booking_date >= $1::date AND booking_date <= $2::date AND cost_center_id IS NOT NULL
         GROUP BY cost_center_id
       ) b ON b.cost_center_id = c.id
       LEFT JOIN billing_cost_center_budgets bu ON bu.cost_center_id = c.id AND bu.year = $3
       WHERE ${where}
       ORDER BY c.tenant_id, c.number`,
      params,
    );
    const items: CostCenterListItem[] = rows.map((r) => ({
      id: r['id'] as string,
      tenantId: r['tenant_id'] as string,
      number: r['number'] as string,
      name: r['name'] as string,
      description: (r['description'] as string | null) ?? null,
      kind: r['kind'] as string,
      parentId: (r['parent_id'] as string | null) ?? null,
      responsible: (r['responsible'] as string | null) ?? null,
      isDefault: !!r['is_default'],
      active: !!r['active'],
      validFrom: (r['valid_from'] as string | null) ?? null,
      validTo: (r['valid_to'] as string | null) ?? null,
      income: round(r['income'] as number),
      expense: round(r['expense'] as number),
      result: round((r['income'] as number) - (r['expense'] as number)),
      totalIncome: 0,
      totalExpense: 0,
      totalResult: 0,
      budgetIncome: r['budget_income'] == null ? null : round(r['budget_income'] as number),
      budgetExpense: r['budget_expense'] == null ? null : round(r['budget_expense'] as number),
      assignmentCount: Number(r['assignments'] ?? 0),
      bookingCount: Number(r['bookings'] ?? 0),
      createdAt: r['created_at'] as Date,
      updatedAt: r['updated_at'] as Date,
    }));

    rollUp(items);

    const search = q.search?.trim().toLowerCase();

    return items.filter(
      (i) =>
        (!q.activeOnly || i.active) &&
        (!search || i.number.toLowerCase().includes(search) || i.name.toLowerCase().includes(search)),
    );
  }

  async get(scope: CostCenterViewScope, id: string) {
    const center = await this.findInScope(scope, id);
    const [budgets, assignments, children] = await Promise.all([
      this.dataSource.query(
        `SELECT year, ${fxBudget('income_budget', '')}::float AS "incomeBudget",
                ${fxBudget('expense_budget', '')}::float AS "expenseBudget", currency AS "enteredCurrency",
                income_budget::float AS "enteredIncomeBudget", expense_budget::float AS "enteredExpenseBudget", note,
                updated_at AS "updatedAt"
         FROM billing_cost_center_budgets WHERE cost_center_id = $1 ORDER BY year DESC`,
        [id],
      ),
      this.dataSource.query(
        `SELECT target_type AS "targetType", COUNT(*)::int AS count
         FROM billing_cost_center_assignments WHERE cost_center_id = $1 GROUP BY target_type`,
        [id],
      ),
      this.dataSource.query(
        `SELECT id, number, name, active FROM billing_cost_centers WHERE parent_id = $1 ORDER BY number`,
        [id],
      ),
    ]);
    const parent = center.parent_id
      ? ((
          await this.dataSource.query(`SELECT id, number, name FROM billing_cost_centers WHERE id = $1`, [
            center.parent_id,
          ])
        )[0] ?? null)
      : null;

    // Figures (budgets) in the viewer's functional currency.
    return { ...mapCenter(center), parent, children, budgets, assignments, currency: functionalCurrency() };
  }

  async create(tenantId: string, dto: CostCenterFieldsDto) {
    return await this.dataSource.transaction(async (manager) => {
      await lockTenantHierarchy(manager, tenantId);
      await this.assertParent(manager, tenantId, null, dto.parentId ?? null);
      assertValidity(dto.validFrom ?? null, dto.validTo ?? null);

      if (dto.isDefault) {
        await manager.query(`UPDATE billing_cost_centers SET is_default = false WHERE tenant_id = $1 AND is_default`, [
          tenantId,
        ]);
      }

      const [row] = await this.uniqueNumber(() =>
        manager.query(
          `INSERT INTO billing_cost_centers
             (tenant_id, number, name, description, kind, parent_id, responsible, is_default, active, valid_from, valid_to)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
          [
            tenantId,
            dto.number,
            dto.name,
            dto.description?.trim() || null,
            dto.kind ?? CostCenterKind.PRIMARY,
            dto.parentId ?? null,
            dto.responsible?.trim() || null,
            dto.isDefault ?? false,
            dto.active ?? true,
            dto.validFrom ?? null,
            dto.validTo ?? null,
          ],
        ),
      );

      return mapCenter(await this.findForWrite(manager, tenantId, row.id));
    });
  }

  async update(tenantId: string, id: string, dto: CostCenterFieldsDto) {
    return await this.dataSource.transaction(async (manager) => {
      await lockTenantHierarchy(manager, tenantId);

      const existing = await this.findForWrite(manager, tenantId, id);

      if (existing.number !== dto.number) {
        // Journal lines keep the number (DATEV KOST1): renumbering would detach them from this cost center.
        const referenced = await manager.query(
          `SELECT 1 FROM billing_accounting_journal_lines WHERE tenant_id = $1 AND cost_center = $2 LIMIT 1`,
          [tenantId, existing.number],
        );

        if (referenced.length > 0) {
          throw new ConflictException('The number is used on accounting journal lines and cannot be changed');
        }
      }

      await this.assertParent(manager, tenantId, id, dto.parentId ?? null);
      assertValidity(dto.validFrom ?? null, dto.validTo ?? null);

      if (dto.isDefault && !existing.is_default) {
        await manager.query(`UPDATE billing_cost_centers SET is_default = false WHERE tenant_id = $1 AND is_default`, [
          tenantId,
        ]);
      }

      await this.uniqueNumber(() =>
        manager.query(
          `UPDATE billing_cost_centers SET number = $3, name = $4, description = $5, kind = $6, parent_id = $7,
                  responsible = $8, is_default = $9, active = $10, valid_from = $11, valid_to = $12, updated_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [
            id,
            tenantId,
            dto.number,
            dto.name,
            dto.description?.trim() || null,
            dto.kind ?? existing.kind,
            dto.parentId ?? null,
            dto.responsible?.trim() || null,
            dto.isDefault ?? existing.is_default,
            dto.active ?? existing.active,
            dto.validFrom ?? null,
            dto.validTo ?? null,
          ],
        ),
      );

      return mapCenter(await this.findForWrite(manager, tenantId, id));
    });
  }

  /** Only unused cost centers can be deleted; used ones are deactivated instead. */
  async delete(tenantId: string, id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.findForWrite(manager, tenantId, id);

      const [usage] = await manager.query(
        `SELECT
           (SELECT COUNT(*) FROM billing_cost_center_bookings WHERE cost_center_id = $1)::int AS bookings,
           (SELECT COUNT(*) FROM billing_cost_centers WHERE parent_id = $1)::int AS children,
           (SELECT COUNT(*) FROM billing_cost_center_allocation_keys
             WHERE source_cost_center_id = $1 OR shares @> jsonb_build_array(jsonb_build_object('costCenterId', $1::text)))::int AS keys,
           (SELECT COUNT(*) FROM billing_invoice_line_items WHERE cost_center_id = $1)::int
             + (SELECT COUNT(*) FROM billing_supplier_invoice_line_items WHERE cost_center_id = $1)::int AS lines`,
        [id],
      );

      if (usage.bookings > 0 || usage.children > 0 || usage.keys > 0 || usage.lines > 0) {
        throw new ConflictException(
          'Cost center is in use (bookings, sub cost centers, allocation keys or document lines); deactivate it instead',
        );
      }

      await manager.query(`DELETE FROM billing_cost_centers WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    });
  }

  // ── Budgets ──────────────────────────────────────────────────────────────

  async upsertBudget(tenantId: string, id: string, year: number, dto: CostCenterBudgetDto) {
    assertYear(year);
    await this.findForWrite(this.dataSource.manager, tenantId, id);
    await this.dataSource.query(
      `INSERT INTO billing_cost_center_budgets
         (tenant_id, cost_center_id, year, income_budget, expense_budget, currency, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (cost_center_id, year) DO UPDATE
         SET income_budget = EXCLUDED.income_budget, expense_budget = EXCLUDED.expense_budget,
             currency = EXCLUDED.currency, note = EXCLUDED.note, updated_at = now()`,
      // Entered in the editor's functional currency (the console shows every figure in it).
      [
        tenantId,
        id,
        year,
        round(dto.incomeBudget),
        round(dto.expenseBudget),
        functionalCurrency(),
        dto.note?.trim() || null,
      ],
    );

    return await this.get({ tenantFilter: tenantId, requestTenantId: tenantId, global: false }, id);
  }

  async deleteBudget(tenantId: string, id: string, year: number): Promise<void> {
    assertYear(year);
    await this.findForWrite(this.dataSource.manager, tenantId, id);
    await this.dataSource.query(
      `DELETE FROM billing_cost_center_budgets WHERE cost_center_id = $1 AND year = $2 AND tenant_id = $3`,
      [id, year, tenantId],
    );
  }

  // ── Default assignments ──────────────────────────────────────────────────

  /** Master data records of a type with their assigned cost center (one tenant). */
  async listTargets(tenantId: string, q: CostCenterAssignmentTargetsQueryDto) {
    const def = TARGETS[q.targetType as CostCenterAssignmentTarget];
    const params: unknown[] = [tenantId, q.targetType];
    const conditions = [`${def.tenant} = $1`];

    if (q.search?.trim()) {
      params.push(likeTerm(q.search));
      conditions.push(`(${def.search.map((c) => `${c} ILIKE $${params.length}`).join(' OR ')})`);
    }

    if (q.costCenterId) {
      params.push(q.costCenterId);
      conditions.push(`a.cost_center_id = $${params.length}`);
    }

    const base = `FROM ${def.from}
      LEFT JOIN billing_cost_center_assignments a ON a.target_type = $2 AND a.target_id = t.id AND a.tenant_id = $1
      LEFT JOIN billing_cost_centers c ON c.id = a.cost_center_id
      WHERE ${conditions.join(' AND ')}`;
    const limit = q.limit ?? 50;
    const offset = q.offset ?? 0;
    const [items, [count]] = await Promise.all([
      this.dataSource.query(
        `SELECT t.id, ${def.label} AS label, ${def.secondary} AS secondary, ${def.active} AS active, c.id AS "costCenterId",
                c.number AS "costCenterNumber", c.name AS "costCenterName"
         ${base} ORDER BY 2 NULLS LAST, t.id LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS total, COUNT(c.id)::int AS assigned ${base}`, params),
    ]);

    return { items, total: count?.total ?? 0, assigned: count?.assigned ?? 0 };
  }

  /** Per master data type: records of the tenant and how many have a default cost center. */
  async assignmentCoverage(tenantId: string) {
    const rows = await Promise.all(
      (Object.keys(TARGETS) as CostCenterAssignmentTarget[]).map(async (targetType) => {
        const def = TARGETS[targetType];
        const [row] = await this.dataSource.query(
          `SELECT COUNT(*)::int AS total, COUNT(a.id)::int AS assigned
           FROM ${def.from}
           LEFT JOIN billing_cost_center_assignments a ON a.target_type = $2 AND a.target_id = t.id AND a.tenant_id = $1
           WHERE ${def.tenant} = $1`,
          [tenantId, targetType],
        );

        return { targetType, total: row?.total ?? 0, assigned: row?.assigned ?? 0 };
      }),
    );

    return rows;
  }

  async setAssignment(tenantId: string, dto: CostCenterAssignmentDto) {
    const def = TARGETS[dto.targetType as CostCenterAssignmentTarget];

    return await this.dataSource.transaction(async (manager) => {
      const target = await manager.query(`SELECT t.id FROM ${def.from} WHERE t.id = $1 AND ${def.tenant} = $2`, [
        dto.targetId,
        tenantId,
      ]);

      if (target.length === 0) {
        throw new NotFoundException('Assignment target not found');
      }

      if (dto.costCenterId === null) {
        await manager.query(
          `DELETE FROM billing_cost_center_assignments WHERE target_type = $1 AND target_id = $2 AND tenant_id = $3`,
          [dto.targetType, dto.targetId, tenantId],
        );

        return { targetType: dto.targetType, targetId: dto.targetId, costCenterId: null };
      }

      await this.findForWrite(manager, tenantId, dto.costCenterId);
      await manager.query(
        `INSERT INTO billing_cost_center_assignments (tenant_id, target_type, target_id, cost_center_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (target_type, target_id) DO UPDATE SET cost_center_id = EXCLUDED.cost_center_id, updated_at = now()
         WHERE billing_cost_center_assignments.tenant_id = EXCLUDED.tenant_id`,
        [tenantId, dto.targetType, dto.targetId, dto.costCenterId],
      );

      return { targetType: dto.targetType, targetId: dto.targetId, costCenterId: dto.costCenterId };
    });
  }

  // ── Journal ──────────────────────────────────────────────────────────────

  async listBookings(scope: CostCenterViewScope, q: CostCenterBookingsQueryDto) {
    const { where, params } = await this.bookingFilter(scope, q);
    const limit = q.limit ?? 50;
    const offset = q.offset ?? 0;
    const [items, [summary]] = await Promise.all([
      this.dataSource.query(
        `${BOOKING_SELECT} WHERE ${where}
         ORDER BY b.booking_date DESC, b.created_at DESC, b.id LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS total,
                COALESCE(SUM(CASE WHEN b.direction = 'income' THEN ${fxAmount('b')} ELSE 0 END), 0)::float AS income,
                COALESCE(SUM(CASE WHEN b.direction = 'expense' THEN ${fxAmount('b')} ELSE 0 END), 0)::float AS expense
         FROM billing_cost_center_bookings b WHERE ${where}`,
        params,
      ),
    ]);
    const unconverted = await this.unconverted(where, params);

    return {
      items: items.map(mapBooking),
      total: summary?.total ?? 0,
      income: round(summary?.income),
      expense: round(summary?.expense),
      /** Currency of income / expense (the viewer's functional currency); rows keep their stored currency. */
      currency: functionalCurrency(),
      /** Ledger currency of the viewed tenant (reallocations are entered in it); null for all tenants. */
      tenantCurrency: scope.tenantFilter !== null ? tenantCurrency(scope.tenantFilter) : null,
      unconverted,
    };
  }

  /** CSV (semicolon separated, UTF-8 BOM) of the filtered journal. */
  async exportBookingsCsv(scope: CostCenterViewScope, q: CostCenterBookingsQueryDto): Promise<string> {
    const { where, params } = await this.bookingFilter(scope, q);
    const rows = (
      await this.dataSource.query(
        `${BOOKING_SELECT} WHERE ${where} ORDER BY b.booking_date, b.created_at, b.id LIMIT ${MAX_EXPORT_ROWS}`,
        params,
      )
    ).map(mapBooking);
    const header = [
      'date',
      'tenant',
      'cost_center',
      'cost_center_name',
      'direction',
      'amount',
      'currency',
      'original_amount',
      'original_currency',
      'fx_rate',
      'source',
      'document',
      'description',
      'origin',
    ];
    const lines = rows.map((r: ReturnType<typeof mapBooking>) =>
      [
        r.bookingDate,
        r.tenantId,
        r.costCenterNumber ?? '',
        r.costCenterName ?? '',
        r.direction,
        r.amount.toFixed(2),
        r.currency,
        r.originalAmount === null ? '' : r.originalAmount.toFixed(2),
        r.originalCurrency ?? '',
        r.fxRate === null ? '' : String(r.fxRate),
        r.sourceType,
        r.documentNumber ?? '',
        r.description,
        r.origin,
      ]
        .map(csvCell)
        .join(';'),
    );

    return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`;
  }

  // ── Reallocations ────────────────────────────────────────────────────────

  async reallocate(tenantId: string, dto: CostCenterReallocationDto, userId: string | null) {
    if (dto.fromCostCenterId === dto.toCostCenterId) {
      throw new BadRequestException('Source and target cost center must differ');
    }

    return await this.dataSource.transaction(async (manager) => {
      const from = await this.findForWrite(manager, tenantId, dto.fromCostCenterId);
      const to = await this.findForWrite(manager, tenantId, dto.toCostCenterId);
      const groupId = this.ledger.newGroupId();
      const amount = round(dto.amount);
      const common = {
        tenantId,
        bookingDate: dto.date,
        direction: dto.direction as CostCenterDirection,
        currency: tenantCurrency(tenantId),
        sourceType: CostCenterSourceType.REALLOCATION,
        sourceId: groupId,
        sourceEvent: 'booked',
        origin: CostCenterOrigin.MANUAL,
        description: dto.description,
        groupId,
        createdByUserId: userId,
      };

      await this.ledger.insertRows(manager, [
        { ...common, costCenterId: from.id, amount: -amount, documentNumber: `${from.number} → ${to.number}` },
        { ...common, costCenterId: to.id, amount, documentNumber: `${from.number} → ${to.number}` },
      ]);

      return { groupId, currency: common.currency };
    });
  }

  /** Reverses a manual reallocation (counter-booking dated `date`, default: original date). */
  async reverseReallocation(tenantId: string, groupId: string, userId: string | null, date?: string) {
    return await this.dataSource.transaction(async (manager) => {
      const rows: Array<Record<string, string>> = await manager.query(
        `SELECT *, booking_date::text AS booking_day FROM billing_cost_center_bookings
         WHERE group_id = $1 AND tenant_id = $2 AND source_type = 'reallocation' AND NOT reversed
         FOR UPDATE`,
        [groupId, tenantId],
      );

      if (rows.length === 0) {
        throw new NotFoundException('Reallocation not found or already reversed');
      }

      const reversalId = this.ledger.newGroupId();

      await manager.query(`UPDATE billing_cost_center_bookings SET reversed = true WHERE group_id = $1`, [groupId]);
      await this.ledger.insertRows(
        manager,
        rows.map((r) => ({
          tenantId,
          costCenterId: r['cost_center_id'],
          bookingDate: date ?? r['booking_day'],
          direction: r['direction'] as CostCenterDirection,
          amount: -Number(r['amount']),
          currency: r['currency'],
          sourceType: CostCenterSourceType.REALLOCATION,
          sourceId: reversalId,
          sourceEvent: 'reversed',
          origin: CostCenterOrigin.MANUAL,
          documentNumber: r['document_number'],
          description: `Reversal: ${r['description']}`.slice(0, 255),
          groupId: reversalId,
          reversalOfGroupId: groupId,
          reversed: true,
          createdByUserId: userId,
        })),
      );

      return { groupId: reversalId };
    });
  }

  // ── Statistics ───────────────────────────────────────────────────────────

  /**
   * Statistics of the ledger; with `includeCosts` (admins) also the calculated internal labour of project hours by
   * cost center (never booked: no ledger rows, no journal, no DATEV).
   */
  async statistics(scope: CostCenterViewScope, from: string, to: string, costCenterId?: string, includeCosts = false) {
    if (from > to) {
      throw new BadRequestException('from must not be after to');
    }

    const { where, params } = await this.bookingFilter(scope, { from, to, costCenterId });
    const query = <T>(sql: string): Promise<T[]> => this.dataSource.query(sql, params);
    const sums = `COALESCE(SUM(CASE WHEN b.direction = 'income' THEN ${fxAmount('b')} ELSE 0 END), 0)::float AS income,
                  COALESCE(SUM(CASE WHEN b.direction = 'expense' THEN ${fxAmount('b')} ELSE 0 END), 0)::float AS expense`;
    const [series, byCenter, bySource, byOrigin, byTenant, budgets] = await Promise.all([
      query<{ bucket: string; income: number; expense: number }>(
        `SELECT to_char(date_trunc('month', b.booking_date), 'YYYY-MM') AS bucket, ${sums}
         FROM billing_cost_center_bookings b WHERE ${where} GROUP BY 1 ORDER BY 1`,
      ),
      query<{ id: string | null; number: string | null; name: string | null; income: number; expense: number }>(
        `SELECT b.cost_center_id AS id, c.number, c.name, ${sums}
         FROM billing_cost_center_bookings b LEFT JOIN billing_cost_centers c ON c.id = b.cost_center_id
         WHERE ${where} GROUP BY 1, 2, 3 ORDER BY 2 NULLS FIRST`,
      ),
      query<{ sourceType: string; income: number; expense: number }>(
        `SELECT b.source_type AS "sourceType", ${sums}
         FROM billing_cost_center_bookings b WHERE ${where} GROUP BY 1 ORDER BY 1`,
      ),
      query<{ origin: string; amount: number; bookings: number }>(
        `SELECT b.origin, COALESCE(SUM(ABS(${fxAmount('b')})), 0)::float AS amount, COUNT(*)::int AS bookings
         FROM billing_cost_center_bookings b WHERE ${where} GROUP BY 1 ORDER BY 2 DESC`,
      ),
      scope.tenantFilter === null
        ? query<{ tenantId: string; income: number; expense: number }>(
            `SELECT b.tenant_id AS "tenantId", ${sums}
             FROM billing_cost_center_bookings b WHERE ${where} GROUP BY 1 ORDER BY 1`,
          )
        : Promise.resolve([]),
      this.budgetRows(scope, from, to, costCenterId),
    ]);
    const unconverted = await this.unconverted(where, params);
    const labour = includeCosts ? await this.labour(scope, from, to, costCenterId) : null;
    const income = series.reduce((s, r) => s + toCents(r.income), 0);
    const expense = series.reduce((s, r) => s + toCents(r.expense), 0);
    const unassigned = byCenter.find((c) => c.id === null);
    const unassignedCents = toCents(unassigned?.income ?? 0) + toCents(unassigned?.expense ?? 0);
    const budgetIncome = budgets.reduce((s, b) => s + toCents(b.budgetIncome), 0);
    const budgetExpense = budgets.reduce((s, b) => s + toCents(b.budgetExpense), 0);
    const budgetedActualExpense = budgets.reduce((s, b) => s + toCents(b.actualExpense), 0);

    return {
      kpis: {
        income: fromCents(income),
        expense: fromCents(expense),
        result: fromCents(income - expense),
        margin: income !== 0 ? (income - expense) / income : null,
        unassigned: fromCents(unassignedCents),
        unassignedShare:
          Math.abs(income) + Math.abs(expense) > 0
            ? Math.abs(unassignedCents) / (Math.abs(income) + Math.abs(expense))
            : 0,
        costCenters: byCenter.filter((c) => c.id !== null).length,
        budgetIncome: fromCents(budgetIncome),
        budgetExpense: fromCents(budgetExpense),
        budgetUtilisation: budgetExpense > 0 ? budgetedActualExpense / budgetExpense : null,
      },
      series: series.map((r) => ({
        bucket: r.bucket,
        income: round(r.income),
        expense: round(r.expense),
        result: round(r.income - r.expense),
      })),
      byCostCenter: byCenter.map((r) => ({
        costCenterId: r.id,
        number: r.number,
        name: r.name,
        income: round(r.income),
        expense: round(r.expense),
        result: round(r.income - r.expense),
      })),
      bySource: bySource.map((r) => ({ sourceType: r.sourceType, income: round(r.income), expense: round(r.expense) })),
      byOrigin: byOrigin.map((r) => ({ origin: r.origin, amount: round(r.amount), bookings: r.bookings })),
      byTenant: byTenant.map((r) => ({ tenantId: r.tenantId, income: round(r.income), expense: round(r.expense) })),
      budget: budgets,
      /**
       * Internal labour of project hours (work and driving time at the employees' cost rates), by the project's cost
       * center (else the tenant default); calculated, not booked. Null without access to internal costs.
       */
      labour: labour
        ? {
            ...labour,
            resultAfterLabour: round(fromCents(income - expense) - labour.costNet),
          }
        : null,
      currency: functionalCurrency(),
      unconverted,
    };
  }

  /** Calculated internal labour of project hours by cost center and month (functional currency of the viewer). */
  private async labour(
    scope: CostCenterViewScope,
    from: string,
    to: string,
    costCenterId?: string,
  ): Promise<{
    costNet: number;
    series: Array<{ bucket: string; labour: number }>;
    byCostCenter: Array<{ costCenterId: string | null; labour: number }>;
  }> {
    const params: unknown[] = [from, to];
    const tenantClause = scope.tenantFilter !== null ? `AND l.tenant_id = $${params.push(scope.tenantFilter)}` : '';
    let centerClause = '';

    if (costCenterId === COST_CENTER_UNASSIGNED) {
      centerClause = 'WHERE x.cost_center_id IS NULL';
    } else if (costCenterId) {
      await this.findInScope(scope, costCenterId);
      centerClause = `WHERE x.cost_center_id IN (${costCenterSubtreeSql(`$${params.push(costCenterId)}`)})`;
    }

    const rows: Array<{ cost_center_id: string | null; bucket: string; amount: number | null }> =
      await this.dataSource.query(
        `SELECT x.cost_center_id, x.bucket, SUM(x.amount)::float AS amount FROM (
           SELECT COALESCE(a.cost_center_id, def.id) AS cost_center_id, to_char(l.d, 'YYYY-MM') AS bucket,
                  billing_fx_convert(l.amount, l.currency, '${functionalCurrency()}', l.d) AS amount
             FROM (
               SELECT u.tenant_id, e.started_at::date AS d, e.project_id,
                      e.cost_rate_net * e.duration_minutes / 60.0 AS amount, e.cost_currency AS currency
                 FROM billing_project_time_entries e
                 JOIN billing_projects p ON p.id = e.project_id
                 JOIN users u ON u.id = p.user_id
                WHERE e.cost_rate_net IS NOT NULL
               UNION ALL
               SELECT t.tenant_id, t.started_at::date, t.project_id,
                      t.cost_rate_net * EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 3600.0, t.cost_currency
                 FROM billing_vehicle_trips t
                WHERE t.project_id IS NOT NULL AND t.voided_at IS NULL AND t.cost_rate_net IS NOT NULL
             ) l
             LEFT JOIN billing_cost_center_assignments a
               ON a.target_type = '${CostCenterAssignmentTarget.PROJECT}' AND a.target_id = l.project_id
              AND a.tenant_id = l.tenant_id
             LEFT JOIN billing_cost_centers def ON def.tenant_id = l.tenant_id AND def.is_default
            WHERE l.d >= $1::date AND l.d <= $2::date ${tenantClause}
         ) x ${centerClause}
         GROUP BY 1, 2 ORDER BY 2`,
        params,
      );
    const byCenter = new Map<string | null, number>();
    const byBucket = new Map<string, number>();
    let total = 0;

    for (const row of rows) {
      // Amounts without a rate into the viewer's currency are left out (like other tenants' bookings).
      const value = Number(row.amount ?? 0);

      total += value;
      byCenter.set(row.cost_center_id, (byCenter.get(row.cost_center_id) ?? 0) + value);
      byBucket.set(row.bucket, (byBucket.get(row.bucket) ?? 0) + value);
    }

    return {
      costNet: round(total),
      series: [...byBucket.entries()].map(([bucket, value]) => ({ bucket, labour: round(value) })),
      byCostCenter: [...byCenter.entries()].map(([id, value]) => ({ costCenterId: id, labour: round(value) })),
    };
  }

  /** Header numbers of the cost center pages (counts + year-to-date figures). */
  async summary(scope: CostCenterViewScope, from: string, to: string) {
    const params: unknown[] = [from, to];
    const tenantClause = scope.tenantFilter !== null ? `AND tenant_id = $3` : '';

    if (scope.tenantFilter !== null) {
      params.push(scope.tenantFilter);
    }

    const [[counts], [figures], [keys], pendingConversion] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE active)::int AS active,
                COUNT(*) FILTER (WHERE is_default)::int AS defaults
         FROM billing_cost_centers WHERE TRUE ${tenantClause.replace('$3', '$1')}`,
        scope.tenantFilter !== null ? [scope.tenantFilter] : [],
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'income' THEN ${fxAmount()} ELSE 0 END), 0)::float AS income,
                COALESCE(SUM(CASE WHEN direction = 'expense' THEN ${fxAmount()} ELSE 0 END), 0)::float AS expense,
                COUNT(*) FILTER (WHERE cost_center_id IS NULL)::int AS unassigned_bookings,
                COALESCE(SUM(ABS(${fxAmount()})) FILTER (WHERE cost_center_id IS NULL), 0)::float AS unassigned_amount
         FROM billing_cost_center_bookings
         WHERE booking_date >= $1::date AND booking_date <= $2::date ${tenantClause}`,
        params,
      ),
      this.dataSource.query(
        `SELECT COUNT(*) FILTER (WHERE active)::int AS active_keys FROM billing_cost_center_allocation_keys
         WHERE TRUE ${tenantClause.replace('$3', '$1')}`,
        scope.tenantFilter !== null ? [scope.tenantFilter] : [],
      ),
      this.ledger.pendingConversion(scope.tenantFilter),
    ]);
    const unconverted = await this.unconverted(
      `b.booking_date >= $1::date AND b.booking_date <= $2::date ${tenantClause.replace('tenant_id', 'b.tenant_id')}`,
      params,
    );

    return {
      costCenters: counts?.total ?? 0,
      activeCostCenters: counts?.active ?? 0,
      hasDefault: (counts?.defaults ?? 0) > 0,
      activeAllocationKeys: keys?.active_keys ?? 0,
      income: round(figures?.income),
      expense: round(figures?.expense),
      result: round((figures?.income ?? 0) - (figures?.expense ?? 0)),
      unassignedBookings: figures?.unassigned_bookings ?? 0,
      unassignedAmount: round(figures?.unassigned_amount),
      /** Every amount above is in this currency (the viewer's functional currency). */
      currency: functionalCurrency(),
      /** Ledger currency of the viewed tenant (reallocation amounts are entered in it); null for all tenants. */
      tenantCurrency: scope.tenantFilter !== null ? tenantCurrency(scope.tenantFilter) : null,
      /** Foreign-currency documents waiting for an exchange rate (not in the figures yet). */
      pendingConversion,
      /** Bookings of other tenants left out because no rate into this currency exists (per their currency). */
      unconverted,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** Bookings of the filter whose amount could not be converted into the viewer's currency (per stored currency). */
  private async unconverted(where: string, params: unknown[]): Promise<Array<{ currency: string; amount: number }>> {
    const rows: Array<{ currency: string; amount: number }> = await this.dataSource.query(
      `SELECT b.currency, COALESCE(SUM(b.amount), 0)::float AS amount
       FROM billing_cost_center_bookings b WHERE ${where} AND ${fxAmount('b')} IS NULL
       GROUP BY 1 ORDER BY 1`,
      params,
    );

    return rows.map((r) => ({ currency: r.currency, amount: round(r.amount) })).filter((r) => r.amount !== 0);
  }

  /**
   * Plan vs. actual per budgeted cost center: yearly budgets prorated to the months of [from, to] they cover; actuals
   * include sub cost centers.
   */
  private async budgetRows(scope: CostCenterViewScope, from: string, to: string, costCenterId?: string) {
    const params: unknown[] = [Number(from.slice(0, 4)), Number(to.slice(0, 4))];
    let where = 'bu.year >= $1 AND bu.year <= $2';

    if (scope.tenantFilter !== null) {
      params.push(scope.tenantFilter);
      where += ` AND bu.tenant_id = $${params.length}`;
    }

    if (costCenterId && costCenterId !== COST_CENTER_UNASSIGNED) {
      params.push(costCenterId);
      where += ` AND bu.cost_center_id IN (${costCenterSubtreeSql(`$${params.length}`)})`;
    }

    const budgets: Array<{ id: string; number: string; name: string; year: number; income: number; expense: number }> =
      await this.dataSource.query(
        `SELECT c.id, c.number, c.name, bu.year, ${fxBudget('bu.income_budget')}::float AS income,
                ${fxBudget('bu.expense_budget')}::float AS expense
         FROM billing_cost_center_budgets bu JOIN billing_cost_centers c ON c.id = bu.cost_center_id
         WHERE ${where} ORDER BY c.number, bu.year`,
        params,
      );
    const result = new Map<
      string,
      {
        costCenterId: string;
        number: string;
        name: string;
        budgetIncome: number;
        budgetExpense: number;
        actualIncome: number;
        actualExpense: number;
      }
    >();

    for (const b of budgets) {
      const share = budgetMonthsInYear(from, to, b.year) / 12;
      const entry = result.get(b.id) ?? {
        costCenterId: b.id,
        number: b.number,
        name: b.name,
        budgetIncome: 0,
        budgetExpense: 0,
        actualIncome: 0,
        actualExpense: 0,
      };

      entry.budgetIncome = round(entry.budgetIncome + b.income * share);
      entry.budgetExpense = round(entry.budgetExpense + b.expense * share);
      result.set(b.id, entry);
    }

    for (const entry of result.values()) {
      const [actual] = await this.dataSource.query(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'income' THEN ${fxAmount()} ELSE 0 END), 0)::float AS income,
                COALESCE(SUM(CASE WHEN direction = 'expense' THEN ${fxAmount()} ELSE 0 END), 0)::float AS expense
         FROM billing_cost_center_bookings
         WHERE booking_date >= $1::date AND booking_date <= $2::date AND cost_center_id IN (${costCenterSubtreeSql('$3')})`,
        [from, to, entry.costCenterId],
      );

      entry.actualIncome = round(actual?.income);
      entry.actualExpense = round(actual?.expense);
    }

    return [...result.values()];
  }

  private async bookingFilter(
    scope: CostCenterViewScope,
    q: Partial<
      Pick<
        CostCenterBookingsQueryDto,
        'from' | 'to' | 'costCenterId' | 'direction' | 'sourceType' | 'origin' | 'search'
      >
    >,
  ): Promise<{ where: string; params: unknown[] }> {
    const params: unknown[] = [];
    const conditions: string[] = [];
    const add = (sql: (p: string) => string, value: unknown) => {
      params.push(value);
      conditions.push(sql(`$${params.length}`));
    };

    if (scope.tenantFilter !== null) {
      add((p) => `b.tenant_id = ${p}`, scope.tenantFilter);
    }

    if (q.from) {
      add((p) => `b.booking_date >= ${p}::date`, q.from);
    }

    if (q.to) {
      add((p) => `b.booking_date <= ${p}::date`, q.to);
    }

    if (q.costCenterId === COST_CENTER_UNASSIGNED) {
      conditions.push('b.cost_center_id IS NULL');
    } else if (q.costCenterId) {
      // Cost center ids are global; the scope check keeps foreign tenants' centers out.
      await this.findInScope(scope, q.costCenterId);
      add((p) => `b.cost_center_id IN (${costCenterSubtreeSql(p)})`, q.costCenterId);
    }

    if (q.direction) {
      add((p) => `b.direction = ${p}`, q.direction);
    }

    if (q.sourceType) {
      add((p) => `b.source_type = ${p}`, q.sourceType);
    }

    if (q.origin) {
      add((p) => `b.origin = ${p}`, q.origin);
    }

    if (q.search?.trim()) {
      add((p) => `(b.description ILIKE ${p} OR b.document_number ILIKE ${p})`, likeTerm(q.search));
    }

    return { where: conditions.length ? conditions.join(' AND ') : 'TRUE', params };
  }

  private async findInScope(scope: CostCenterViewScope, id: string): Promise<Record<string, any>> {
    const rows = await this.dataSource.query(
      `SELECT *, valid_from::text AS valid_from, valid_to::text AS valid_to FROM billing_cost_centers
       WHERE id = $1 ${scope.tenantFilter !== null ? 'AND tenant_id = $2' : ''}`,
      scope.tenantFilter !== null ? [id, scope.tenantFilter] : [id],
    );

    if (!rows[0]) {
      throw new NotFoundException('Cost center not found');
    }

    return rows[0];
  }

  async findForWrite(manager: EntityManager, tenantId: string, id: string): Promise<Record<string, any>> {
    const rows = await manager.query(
      `SELECT *, valid_from::text AS valid_from, valid_to::text AS valid_to FROM billing_cost_centers
       WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );

    if (!rows[0]) {
      throw new NotFoundException('Cost center not found');
    }

    return rows[0];
  }

  /** Parent must exist in the same tenant and must not be the center itself or one of its descendants. */
  private async assertParent(
    manager: EntityManager,
    tenantId: string,
    id: string | null,
    parentId: string | null,
  ): Promise<void> {
    if (!parentId) {
      return;
    }

    await this.findForWrite(manager, tenantId, parentId);

    if (!id) {
      return;
    }

    const cycle = await manager.query(`SELECT 1 FROM (${costCenterSubtreeSql('$1')}) s(id) WHERE s.id = $2`, [
      id,
      parentId,
    ]);

    if (cycle.length > 0) {
      throw new BadRequestException('A cost center cannot be placed below itself or one of its sub cost centers');
    }
  }

  private async uniqueNumber<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          (error as { constraint?: string }).constraint === 'uq_billing_cost_centers_tenant_default'
            ? 'Another cost center became the default at the same time; reload and try again'
            : 'A cost center with this number already exists',
        );
      }

      throw error;
    }
  }
}

/** Serializes hierarchy / default changes of a tenant (cycle check and default switch see committed state). */
async function lockTenantHierarchy(manager: EntityManager, tenantId: string): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`billing-cost-centers:${tenantId}`]);
}

/** Ids of a cost center and all its descendants (`param` = SQL parameter of the root id). */
export function costCenterSubtreeSql(param: string): string {
  return `WITH RECURSIVE tree AS (
      SELECT id FROM billing_cost_centers WHERE id = ${param}::uuid
      UNION SELECT c.id FROM billing_cost_centers c JOIN tree t ON c.parent_id = t.id
    ) SELECT id FROM tree`;
}

const BOOKING_SELECT = `SELECT b.id, b.tenant_id, b.cost_center_id, c.number AS cost_center_number, c.name AS cost_center_name,
    b.booking_date::text AS booking_date, b.direction, b.amount::float AS amount, b.currency,
    b.original_amount::float AS original_amount, b.original_currency, b.fx_rate::float AS fx_rate,
    b.fx_rate_date::text AS fx_rate_date, b.source_type, b.source_id,
    b.source_line_id, b.source_event, b.origin, b.document_number, b.description, b.counterparty_type,
    b.counterparty_id, b.group_id, b.allocation_run_id, b.reversal_of_group_id, b.reversed, b.created_at
  FROM billing_cost_center_bookings b LEFT JOIN billing_cost_centers c ON c.id = b.cost_center_id`;

function mapBooking(r: Record<string, any>) {
  return {
    id: r['id'] as string,
    tenantId: r['tenant_id'] as string,
    costCenterId: (r['cost_center_id'] as string | null) ?? null,
    costCenterNumber: (r['cost_center_number'] as string | null) ?? null,
    costCenterName: (r['cost_center_name'] as string | null) ?? null,
    bookingDate: r['booking_date'] as string,
    direction: r['direction'] as string,
    amount: round(r['amount'] as number),
    currency: r['currency'] as string,
    /** Document amount / currency / rate of converted foreign-currency bookings (null otherwise). */
    originalAmount:
      r['original_amount'] === null || r['original_amount'] === undefined ? null : round(r['original_amount']),
    originalCurrency: (r['original_currency'] as string | null) ?? null,
    fxRate: (r['fx_rate'] as number | null) ?? null,
    fxRateDate: (r['fx_rate_date'] as string | null) ?? null,
    sourceType: r['source_type'] as string,
    sourceId: r['source_id'] as string,
    sourceLineId: (r['source_line_id'] as string | null) ?? null,
    sourceEvent: r['source_event'] as string,
    origin: r['origin'] as string,
    documentNumber: (r['document_number'] as string | null) ?? null,
    description: r['description'] as string,
    counterpartyType: (r['counterparty_type'] as string | null) ?? null,
    counterpartyId: (r['counterparty_id'] as string | null) ?? null,
    groupId: (r['group_id'] as string | null) ?? null,
    allocationRunId: (r['allocation_run_id'] as string | null) ?? null,
    reversalOfGroupId: (r['reversal_of_group_id'] as string | null) ?? null,
    reversed: !!r['reversed'],
    createdAt: r['created_at'] as Date,
  };
}

function mapCenter(r: Record<string, any>) {
  return {
    id: r['id'] as string,
    tenantId: r['tenant_id'] as string,
    number: r['number'] as string,
    name: r['name'] as string,
    description: (r['description'] as string | null) ?? null,
    kind: r['kind'] as string,
    parentId: (r['parent_id'] as string | null) ?? null,
    responsible: (r['responsible'] as string | null) ?? null,
    isDefault: !!r['is_default'],
    active: !!r['active'],
    validFrom: (r['valid_from'] as string | null) ?? null,
    validTo: (r['valid_to'] as string | null) ?? null,
    createdAt: r['created_at'] as Date,
    updatedAt: r['updated_at'] as Date,
  };
}

/** Adds the totals of all descendants (cycle-safe; parents outside the list are ignored). */
function rollUp(items: CostCenterListItem[]): void {
  const byId = new Map(items.map((i) => [i.id, i]));
  const children = new Map<string, CostCenterListItem[]>();

  for (const item of items) {
    if (item.parentId && byId.has(item.parentId)) {
      children.set(item.parentId, [...(children.get(item.parentId) ?? []), item]);
    }
  }

  const visit = (item: CostCenterListItem, seen: Set<string>): [number, number] => {
    let income = toCents(item.income);
    let expense = toCents(item.expense);

    for (const child of children.get(item.id) ?? []) {
      if (seen.has(child.id)) {
        continue;
      }

      seen.add(child.id);

      const [ci, ce] = visit(child, seen);

      income += ci;
      expense += ce;
    }

    return [income, expense];
  };

  for (const item of items) {
    const [income, expense] = visit(item, new Set([item.id]));

    item.totalIncome = fromCents(income);
    item.totalExpense = fromCents(expense);
    item.totalResult = fromCents(income - expense);
  }
}

function assertValidity(from: string | null, to: string | null): void {
  if (from && to && from > to) {
    throw new BadRequestException('validFrom must not be after validTo');
  }
}

function assertYear(year: number): void {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new BadRequestException('Invalid budget year');
  }
}

/** Number of months of `year` covered by [from, to] (partial months count as whole months). */
export function budgetMonthsInYear(from: string, to: string, year: number): number {
  const start = Math.max(Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1, year * 12);
  const end = Math.min(Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7)) - 1, year * 12 + 11);

  return Math.max(0, end - start + 1);
}

function csvCell(value: string): string {
  // Formula injection guard for spreadsheet apps.
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value;

  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Functional currency of a tenant (its ledger currency), also when a global admin acts for it. */
function tenantCurrency(tenantId: string): string {
  return runWithTenantId(tenantId, () => functionalCurrency());
}

function functionalCurrency(): string {
  const currency = ((process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY ?? 'EUR').trim().toUpperCase() || 'EUR').slice(
    0,
    3,
  );

  return /^[A-Z]{3}$/.test(currency) ? currency : 'EUR';
}

/**
 * Booking amount in the viewer's functional currency: bookings are stored in their tenant's functional currency, so
 * other tenants (and the all-tenants view) are converted at the booking date; NULL without a rate (left out of the
 * sums and listed as unconverted). The currency literal is validated (three letters).
 */
function fxAmount(alias = ''): string {
  const a = alias ? `${alias}.` : '';

  return `billing_fx_convert(${a}amount, ${a}currency, '${functionalCurrency()}', ${a}booking_date)`;
}

/** Budget in the viewer's functional currency (entered in another currency: today's rate). */
function fxBudget(column: string, alias = 'bu'): string {
  const a = alias ? `${alias}.` : '';

  return `billing_fx_convert(${column}, ${a}currency, '${functionalCurrency()}', CURRENT_DATE)`;
}
