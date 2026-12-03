import { runWithTenantId } from '@forepath/shared/backend';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { fromCents, toCents } from '../../accounting/utils/accounting-money.util';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import {
  COST_CENTER_ALLOCATION_AUTO_RUN_SETTING,
  CostCenterAllocationRunStatus,
  CostCenterAllocationTrigger,
  CostCenterDirection,
  CostCenterOrigin,
  CostCenterSourceType,
} from '../constants/cost-center.constants';
import type { CostCenterAllocationKeyDto, CostCenterAllocationRunsQueryDto } from '../dto/cost-center.dto';
import type { CostCenterAllocationShare } from '../entities/cost-center-allocation-key.entity';
import type { CostCenterViewScope } from '../utils/cost-center-scope.util';

import { CostCenterLedgerService } from './cost-center-ledger.service';
import { publishCostCenterEvent } from './cost-center-notifier';

export interface AllocationPreview {
  keyId: string;
  period: string;
  bookingDate: string;
  baseAmount: number;
  /** Ledger currency of the tenant (base and shares). */
  currency: string;
  sourceCostCenterId: string;
  shares: Array<{ costCenterId: string; number: string; name: string; percent: number; amount: number }>;
  bookedRunId: string | null;
}

/** Last day of a `YYYY-MM` period. */
export function allocationPeriodEnd(period: string): string {
  const [y, m] = period.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();

  return `${period}-${String(last).padStart(2, '0')}`;
}

/** Previous calendar month of a date (`YYYY-MM`). */
export function previousAllocationPeriod(today: Date): string {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));

  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Splits cents by percent (largest remainder, the sum always equals `total`).
 */
export function splitCentsByPercent(total: number, percents: number[]): number[] {
  const exact = percents.map((p) => (total * p) / 100);
  const cents = exact.map((e) => Math.trunc(e));
  let remainder = total - cents.reduce((s, c) => s + c, 0);
  const step = Math.sign(remainder);
  const order = exact.map((e, i) => ({ i, rest: Math.abs(e - Math.trunc(e)) })).sort((a, b) => b.rest - a.rest);

  for (const { i } of order) {
    if (remainder === 0) {
      break;
    }

    cents[i] += step;
    remainder -= step;
  }

  return cents;
}

/**
 * Allocation keys (Umlagen): a sender cost center's net expenses of a month are moved to receivers by percent
 * (expense −base on the sender, +share on each receiver, dated on the period's last day). One booked run per key and
 * period; a run can be reversed and booked again. Received allocations count towards a sender's base (step ladder);
 * its own outgoing allocations do not. Runs are manual (with preview) or automatic for the previous month when the
 * tenant enables BILLING_COST_CENTER_ALLOCATION_AUTO_RUN.
 */
@Injectable()
export class CostCenterAllocationService {
  private readonly logger = new Logger(CostCenterAllocationService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: CostCenterLedgerService,
    @Optional() private readonly notifications?: BillingNotificationPublisher,
  ) {}

  // ── Keys ─────────────────────────────────────────────────────────────────

  async listKeys(scope: CostCenterViewScope) {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT k.id, k.tenant_id AS "tenantId", k.name, k.description, k.source_cost_center_id AS "sourceCostCenterId",
              c.number AS "sourceNumber", c.name AS "sourceName", k.shares, k.active, k.created_at AS "createdAt",
              k.updated_at AS "updatedAt",
              (SELECT MAX(r.period) FROM billing_cost_center_allocation_runs r
                WHERE r.key_id = k.id AND r.status = 'booked') AS "lastPeriod"
       FROM billing_cost_center_allocation_keys k JOIN billing_cost_centers c ON c.id = k.source_cost_center_id
       ${scope.tenantFilter !== null ? 'WHERE k.tenant_id = $1' : ''}
       ORDER BY k.tenant_id, k.name`,
      scope.tenantFilter !== null ? [scope.tenantFilter] : [],
    );
    const ids = [
      ...new Set(rows.flatMap((r) => (r['shares'] as CostCenterAllocationShare[]).map((s) => s.costCenterId))),
    ];
    const centers: Array<{ id: string; number: string; name: string }> = ids.length
      ? await this.dataSource.query(`SELECT id, number, name FROM billing_cost_centers WHERE id = ANY($1)`, [ids])
      : [];
    const byId = new Map(centers.map((c) => [c.id, c]));

    return rows.map((r) => ({
      ...r,
      shares: (r['shares'] as CostCenterAllocationShare[]).map((s) => ({
        ...s,
        number: byId.get(s.costCenterId)?.number ?? null,
        name: byId.get(s.costCenterId)?.name ?? null,
      })),
    }));
  }

  async createKey(tenantId: string, dto: CostCenterAllocationKeyDto) {
    return await this.dataSource.transaction(async (manager) => {
      const shares = await this.validateKey(manager, tenantId, null, dto);
      const [row] = await manager.query(
        `INSERT INTO billing_cost_center_allocation_keys (tenant_id, name, description, source_cost_center_id, shares, active)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6) RETURNING id`,
        [
          tenantId,
          dto.name,
          dto.description?.trim() || null,
          dto.sourceCostCenterId,
          JSON.stringify(shares),
          dto.active ?? true,
        ],
      );

      return { id: row.id as string };
    });
  }

  async updateKey(tenantId: string, id: string, dto: CostCenterAllocationKeyDto) {
    return await this.dataSource.transaction(async (manager) => {
      await this.findKey(manager, tenantId, id);

      const shares = await this.validateKey(manager, tenantId, id, dto);

      await manager.query(
        `UPDATE billing_cost_center_allocation_keys
         SET name = $3, description = $4, source_cost_center_id = $5, shares = $6::jsonb, active = $7, updated_at = now()
         WHERE id = $1 AND tenant_id = $2`,
        [
          id,
          tenantId,
          dto.name,
          dto.description?.trim() || null,
          dto.sourceCostCenterId,
          JSON.stringify(shares),
          dto.active ?? true,
        ],
      );

      return { id };
    });
  }

  async deleteKey(tenantId: string, id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.findKey(manager, tenantId, id);

      const runs = await manager.query(`SELECT 1 FROM billing_cost_center_allocation_runs WHERE key_id = $1 LIMIT 1`, [
        id,
      ]);

      if (runs.length > 0) {
        throw new ConflictException('The allocation key has runs; deactivate it instead');
      }

      await manager.query(`DELETE FROM billing_cost_center_allocation_keys WHERE id = $1 AND tenant_id = $2`, [
        id,
        tenantId,
      ]);
    });
  }

  // ── Runs ─────────────────────────────────────────────────────────────────

  async preview(
    tenantId: string,
    keyId: string,
    period: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<AllocationPreview> {
    const key = await this.findKey(manager, tenantId, keyId);
    const bookingDate = allocationPeriodEnd(period);
    const [base] = await manager.query(
      `SELECT COALESCE(SUM(b.amount), 0)::text AS amount FROM billing_cost_center_bookings b
       WHERE b.cost_center_id = $1 AND b.tenant_id = $2 AND b.direction = 'expense'
         AND b.booking_date >= $3::date AND b.booking_date <= $4::date
         AND (b.allocation_run_id IS NULL OR b.allocation_run_id NOT IN (
           -- Runs this cost center sent (its own negative booking row), whatever the key's sender is today.
           SELECT x.allocation_run_id FROM billing_cost_center_bookings x
           WHERE x.source_type = 'allocation' AND x.source_event = 'booked' AND x.cost_center_id = $1
             AND x.amount < 0 AND x.allocation_run_id IS NOT NULL))`,
      [key.source_cost_center_id, tenantId, `${period}-01`, bookingDate],
    );
    const shares = key.shares as CostCenterAllocationShare[];
    const centers: Array<{ id: string; number: string; name: string }> = await manager.query(
      `SELECT id, number, name FROM billing_cost_centers WHERE id = ANY($1) AND tenant_id = $2`,
      [shares.map((s) => s.costCenterId), tenantId],
    );
    const byId = new Map(centers.map((c) => [c.id, c]));
    const baseCents = toCents(base?.amount);
    const split = splitCentsByPercent(
      baseCents,
      shares.map((s) => s.percent),
    );
    const [booked] = await manager.query(
      `SELECT id FROM billing_cost_center_allocation_runs WHERE key_id = $1 AND period = $2 AND status = 'booked'`,
      [keyId, period],
    );

    return {
      keyId,
      period,
      bookingDate,
      baseAmount: fromCents(baseCents),
      /** Ledger currency of the tenant (base and shares). */
      currency: tenantCurrency(tenantId),
      sourceCostCenterId: key.source_cost_center_id,
      shares: shares.map((s, i) => ({
        costCenterId: s.costCenterId,
        number: byId.get(s.costCenterId)?.number ?? '',
        name: byId.get(s.costCenterId)?.name ?? '',
        percent: s.percent,
        amount: fromCents(split[i]),
      })),
      bookedRunId: booked?.id ?? null,
    };
  }

  async run(
    tenantId: string,
    keyId: string,
    period: string,
    trigger: CostCenterAllocationTrigger,
    userId: string | null,
  ): Promise<{ runId: string; baseAmount: number; currency: string } | null> {
    return await this.dataSource.transaction(async (manager) => {
      // Serialize runs of a key (preview + insert must see the same base).
      await manager.query(`SELECT id FROM billing_cost_center_allocation_keys WHERE id = $1 FOR UPDATE`, [keyId]);

      const preview = await this.preview(tenantId, keyId, period, manager);
      const key = await this.findKey(manager, tenantId, keyId);

      if (!key.active) {
        throw new BadRequestException('The allocation key is inactive');
      }

      if (preview.bookedRunId) {
        throw new ConflictException('This key was already allocated for the period; reverse that run first');
      }

      if (toCents(preview.baseAmount) <= 0) {
        if (trigger === CostCenterAllocationTrigger.AUTOMATIC) {
          return null;
        }

        throw new BadRequestException('Nothing to allocate: the sender cost center has no net expenses in this period');
      }

      const [run] = await manager.query(
        `INSERT INTO billing_cost_center_allocation_runs (tenant_id, key_id, period, base_amount, status, trigger, created_by_user_id)
         VALUES ($1, $2, $3, $4, 'booked', $5, $6) RETURNING id`,
        [tenantId, keyId, period, preview.baseAmount.toFixed(2), trigger, userId],
      );
      const common = {
        tenantId,
        bookingDate: preview.bookingDate,
        direction: CostCenterDirection.EXPENSE,
        currency: tenantCurrency(tenantId),
        sourceType: CostCenterSourceType.ALLOCATION,
        sourceId: run.id as string,
        sourceEvent: 'booked',
        origin: CostCenterOrigin.ALLOCATION,
        documentNumber: period,
        groupId: run.id as string,
        allocationRunId: run.id as string,
        createdByUserId: userId,
      };

      await this.ledger.insertRows(manager, [
        {
          ...common,
          costCenterId: preview.sourceCostCenterId,
          amount: -preview.baseAmount,
          description: `Allocation ${key.name} ${period}`.slice(0, 255),
        },
        ...preview.shares
          .filter((s) => toCents(s.amount) !== 0)
          .map((s) => ({
            ...common,
            costCenterId: s.costCenterId,
            amount: s.amount,
            description: `Allocation ${key.name} ${period} (${s.percent} %)`.slice(0, 255),
          })),
      ]);

      return { runId: run.id as string, baseAmount: preview.baseAmount, currency: preview.currency };
    });
  }

  async reverseRun(tenantId: string, runId: string, userId: string | null): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const [run] = await manager.query(
        `SELECT * FROM billing_cost_center_allocation_runs WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [runId, tenantId],
      );

      if (!run) {
        throw new NotFoundException('Allocation run not found');
      }

      if (run.status !== CostCenterAllocationRunStatus.BOOKED) {
        throw new ConflictException('The allocation run is already reversed');
      }

      const rows: Array<Record<string, any>> = await manager.query(
        `SELECT * FROM billing_cost_center_bookings WHERE allocation_run_id = $1 AND NOT reversed`,
        [runId],
      );

      await manager.query(`UPDATE billing_cost_center_bookings SET reversed = true WHERE allocation_run_id = $1`, [
        runId,
      ]);
      await manager.query(
        `UPDATE billing_cost_center_allocation_runs SET status = 'reversed', reversed_at = now() WHERE id = $1`,
        [runId],
      );
      await this.ledger.insertRows(
        manager,
        rows.map((r) => ({
          tenantId,
          costCenterId: r['cost_center_id'],
          bookingDate: allocationPeriodEnd(run.period),
          direction: r['direction'] as CostCenterDirection,
          amount: -Number(r['amount']),
          currency: r['currency'],
          sourceType: CostCenterSourceType.ALLOCATION,
          sourceId: runId,
          sourceEvent: 'reversed',
          origin: CostCenterOrigin.ALLOCATION,
          documentNumber: r['document_number'],
          description: `Reversal: ${r['description']}`.slice(0, 255),
          groupId: runId,
          allocationRunId: runId,
          reversalOfGroupId: runId,
          reversed: true,
          createdByUserId: userId,
        })),
      );
    });
  }

  async listRuns(scope: CostCenterViewScope, q: CostCenterAllocationRunsQueryDto) {
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (scope.tenantFilter !== null) {
      params.push(scope.tenantFilter);
      conditions.push(`r.tenant_id = $${params.length}`);
    }

    if (q.keyId) {
      params.push(q.keyId);
      conditions.push(`r.key_id = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    // Key figures over every run of the scope (not only the returned page).
    const scopeParams = scope.tenantFilter !== null ? [scope.tenantFilter] : [];
    const scopeWhere = scope.tenantFilter !== null ? 'WHERE r.tenant_id = $1' : '';
    const [items, [count], [figures]] = await Promise.all([
      this.dataSource.query(
        `SELECT r.id, r.tenant_id AS "tenantId", r.key_id AS "keyId", k.name AS "keyName", r.period,
                r.base_amount::float AS "baseAmount", r.status, r.trigger, r.created_at AS "createdAt",
                (SELECT b.currency FROM billing_cost_center_bookings b WHERE b.allocation_run_id = r.id LIMIT 1)
                  AS currency,
                r.reversed_at AS "reversedAt"
         FROM billing_cost_center_allocation_runs r JOIN billing_cost_center_allocation_keys k ON k.id = r.key_id
         ${where} ORDER BY r.period DESC, r.created_at DESC LIMIT ${q.limit ?? 50} OFFSET ${q.offset ?? 0}`,
        params,
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS total FROM billing_cost_center_allocation_runs r ${where}`,
        params,
      ),
      this.dataSource.query(
        `SELECT COUNT(*) FILTER (WHERE r.status = 'booked')::int AS booked,
                COUNT(*) FILTER (WHERE r.status = 'reversed')::int AS reversed,
                COUNT(*) FILTER (WHERE r.status = 'booked' AND r.trigger = 'automatic')::int AS automatic,
                MAX(r.period) FILTER (WHERE r.status = 'booked') AS "lastPeriod"
         FROM billing_cost_center_allocation_runs r ${scopeWhere}`,
        scopeParams,
      ),
    ]);

    return {
      items,
      total: count?.total ?? 0,
      summary: {
        booked: figures?.booked ?? 0,
        reversed: figures?.reversed ?? 0,
        automatic: figures?.automatic ?? 0,
        lastPeriod: figures?.lastPeriod ?? null,
      },
    };
  }

  /**
   * Automatic runs of the current tenant (job context): every active key for the previous month, when the tenant
   * enabled BILLING_COST_CENTER_ALLOCATION_AUTO_RUN. Keys already booked for the period are skipped.
   */
  async autoRun(tenantId: string, today = new Date()): Promise<number> {
    if ((process.env[COST_CENTER_ALLOCATION_AUTO_RUN_SETTING] ?? '').trim().toLowerCase() !== 'true') {
      return 0;
    }

    const period = previousAllocationPeriod(today);
    const keys: Array<{ id: string }> = await this.dataSource.query(
      `SELECT k.id FROM billing_cost_center_allocation_keys k
       WHERE k.tenant_id = $1 AND k.active
         AND NOT EXISTS (SELECT 1 FROM billing_cost_center_allocation_runs r
                         WHERE r.key_id = k.id AND r.period = $2 AND r.status = 'booked')
       ORDER BY k.created_at`,
      [tenantId, period],
    );
    let booked = 0;

    for (const key of keys) {
      try {
        const result = await this.run(tenantId, key.id, period, CostCenterAllocationTrigger.AUTOMATIC, null);

        if (result) {
          booked++;
          publishCostCenterEvent(this.notifications, tenantId, 'cost_center.allocation.booked', {
            runId: result.runId,
            keyId: key.id,
            period,
            baseAmount: result.baseAmount,
            currency: result.currency,
            trigger: CostCenterAllocationTrigger.AUTOMATIC,
          });
        }
      } catch (error) {
        this.logger.warn(`Automatic allocation ${key.id} ${period} failed: ${(error as Error).message}`);
      }
    }

    return booked;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private async findKey(manager: EntityManager, tenantId: string, id: string): Promise<Record<string, any>> {
    const [key] = await manager.query(
      `SELECT * FROM billing_cost_center_allocation_keys WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );

    if (!key) {
      throw new NotFoundException('Allocation key not found');
    }

    return key;
  }

  private async validateKey(
    manager: EntityManager,
    tenantId: string,
    id: string | null,
    dto: CostCenterAllocationKeyDto,
  ): Promise<CostCenterAllocationShare[]> {
    const ids = dto.shares.map((s) => s.costCenterId);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each receiving cost center may appear only once');
    }

    if (ids.includes(dto.sourceCostCenterId)) {
      throw new BadRequestException('The sender cannot receive its own allocation');
    }

    const total = dto.shares.reduce((s, x) => s + Math.round(x.percent * 10000), 0);

    if (total !== 100 * 10000) {
      throw new BadRequestException('Shares must add up to 100 %');
    }

    const found: Array<{ id: string }> = await manager.query(
      `SELECT id FROM billing_cost_centers WHERE tenant_id = $1 AND id = ANY($2)`,
      [tenantId, [...ids, dto.sourceCostCenterId]],
    );

    if (found.length !== ids.length + 1) {
      throw new BadRequestException('Unknown cost center in allocation key');
    }

    if (dto.active ?? true) {
      const other = await manager.query(
        `SELECT 1 FROM billing_cost_center_allocation_keys
         WHERE tenant_id = $1 AND source_cost_center_id = $2 AND active ${id ? 'AND id <> $3' : ''}`,
        id ? [tenantId, dto.sourceCostCenterId, id] : [tenantId, dto.sourceCostCenterId],
      );

      if (other.length > 0) {
        throw new ConflictException('The sender already has an active allocation key');
      }
    }

    return dto.shares.map((s) => ({ costCenterId: s.costCenterId, percent: Math.round(s.percent * 10000) / 10000 }));
  }
}

/** Functional currency of a tenant (its ledger currency), also when a global admin acts for it. */
function tenantCurrency(tenantId: string): string {
  return runWithTenantId(tenantId, () => functionalCurrency());
}

function functionalCurrency(): string {
  return ((process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY ?? 'EUR').trim().toUpperCase() || 'EUR').slice(0, 3);
}
